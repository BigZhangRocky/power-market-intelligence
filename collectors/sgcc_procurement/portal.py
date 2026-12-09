"""Read-only requests used by the official public ECP and ETP websites."""
from dataclasses import dataclass
from datetime import date
from email.message import Message
import json
import re
import time
from urllib.parse import urlencode, unquote, urlsplit
from urllib.robotparser import RobotFileParser
from zipfile import BadZipFile

import requests

from documents import batch_numbers, clean, hash_bytes, html_records, parse_attachment

AGENT = "PowerMarketIntelligence/1.0"
ORIGINS = {"ecp": "https://ecp.sgcc.com.cn", "etp": "https://sgccetp.com.cn"}
ROOTS = {"ecp": "/ecp2.0/ecpwcmcore//index/", "etp": "/ecpwcmcore/index/"}
PORTALS = {"ecp": "/ecp2.0/portal/", "etp": "/portal/"}
ROUTES = {
    "doci-bid": ("getNoticeBid", "notice"),
    "doci-win": ("getNoticeWin", "notice"),
    "doci-change": ("getChangeBid", "chgNotice"),
    "doci-waste": ("getNoticeWaste", "notice"),
}
PAGE_SIZE = 20
CAPS = (12_000_000, 24_000_000)
ID = re.compile(r"[0-9]+")
KEYWORDS = ("电力市场", "电力现货", "辅助服务", "调度自动化", "调度控制", "电力调度",
            "安全校核", "调控云", "调度云", "D5000", "D5200", "EMS", "国调", "网调", "省调",
            "电网调度", "电力交易中心", "电科院", "数字化项目", "数字化设备", "数字化服务",
            "国网数字化", "数字化物资", "调度类硬件", "调度类软件")


class PortalError(RuntimeError):
    pass


class AccessDenied(PortalError):
    pass


class Unsupported(PortalError):
    pass


@dataclass(frozen=True)
class Page:
    total: int
    rows: list
    request: dict


def as_id(value):
    if not ID.fullmatch(str(value)):
        raise PortalError("官网返回了不可识别的公告标识")
    return str(value)


def publish_day(value):
    return date.fromisoformat(str(value)[:10]).isoformat()


def classify(title, doctype):
    if any(word in title for word in ("澄清", "变更", "更正", "延期")) or doctype == "doci-change":
        return "变更"
    if any(word in title for word in ("流标", "终止", "失败")) or doctype == "doci-waste":
        return "流标或终止"
    if any(word in title for word in ("候选人", "预成交", "拟成交")):
        return "候选"
    if doctype == "doci-win":
        return "中标或成交"
    return "招标或采购"


def lot_groups(demand, awards, amounts):
    result = {}
    for kind, items in (("demand", demand), ("award", awards), ("amount", amounts)):
        for row in items:
            lot = row.get("分标编号")
            name = row.get("包名称") or row.get("包号") or row.get("标包名称")
            if not lot or not name:
                continue
            item = result.setdefault((lot, name), {
                "lot_number": lot, "package_name": name, "package_numbers": set(),
                "lot_names": set(), "project_units": set(), "demand_units": set(),
                "demand_rows": 0, "association": "待复核",
            })
            if row.get("分包编号"):
                item["package_numbers"].add(row["分包编号"])
            lot_name = row.get("分标名称") or row.get("sheet") or ""
            if lot_name:
                item["lot_names"].add(lot_name)
            for field, key in (("项目单位", "project_units"), ("需求单位", "demand_units")):
                if row.get(field):
                    item[key].update(v.strip() for v in re.split(r"[,，;；]", row[field]) if v.strip())
            if kind == "demand":
                item["demand_rows"] += 1
            context = " ".join((lot_name, row.get("项目名称", ""), row.get("物资名称", "")))
            if any(x.casefold() in context.casefold() for x in KEYWORDS[:16] + KEYWORDS[-2:]):
                item["association"] = "调度或电力市场候选"
    return [{key: sorted(value) if isinstance(value, set) else value for key, value in item.items()}
            for item in result.values()]


class Portal:
    def __init__(self, source, logger):
        self.source = source
        self.origin = ORIGINS[source]
        self.base = self.origin + ROOTS[source]
        self.session = requests.Session()
        self.session.headers["User-Agent"] = AGENT
        self.last_request = 0.0
        self.delay = 1.0
        self.robots = RobotFileParser(self.origin + "/robots.txt")
        self.robots_state = "unknown"
        self.log = logger
        self.check_robots()

    def close(self):
        self.session.close()

    def check_robots(self):
        try:
            raw, _ = self._request("GET", self.robots.url, timeout=7, attempts=1, missing_ok=True)
        except PortalError as error:
            if isinstance(error, AccessDenied):
                raise
            self.robots_state = "no_response"
            return
        if raw is None:
            self.robots_state = "not_found"
        elif raw.lstrip().startswith(b"<"):
            self.robots_state = "not_text"
        else:
            self.robots.parse(raw.decode("utf8", errors="replace").splitlines())
            self.robots_state = "checked"
            self.delay = max(self.delay, self.robots.crawl_delay(AGENT) or 0)
            rate = self.robots.request_rate(AGENT)
            if rate:
                self.delay = max(self.delay, rate.seconds / rate.requests)

    def _request(self, method, url, payload=None, *, limit=CAPS[0], timeout=30, attempts=3, missing_ok=False):
        if urlsplit(url).netloc != urlsplit(self.origin).netloc or urlsplit(url).scheme != "https":
            raise AccessDenied("请求离开已验证的官网域名")
        if self.robots_state == "checked" and not self.robots.can_fetch(AGENT, url):
            raise AccessDenied("robots.txt 禁止访问该地址")
        for attempt in range(1, attempts + 1):
            time.sleep(max(0, self.last_request + self.delay - time.monotonic()))
            self.last_request = time.monotonic()
            try:
                with self.session.request(method, url, json=payload, stream=True,
                                          timeout=(min(10, timeout), timeout), allow_redirects=False) as response:
                    code = response.status_code
                    self.log({"method": method, "url": url, "http_status": code, "attempt": attempt,
                              "content_type": response.headers.get("Content-Type")})
                    if code in (401, 403, 429) or 300 <= code < 400:
                        raise AccessDenied(f"{urlsplit(url).path} 返回 HTTP {code}，已停止该渠道")
                    if missing_ok and code in (404, 410):
                        return None, {}
                    if code in (500, 502, 503, 504) and attempt < attempts:
                        time.sleep(2 ** attempt)
                        continue
                    if code != 200:
                        raise PortalError(f"{urlsplit(url).path} 返回 HTTP {code}")
                    raw = bytearray()
                    for chunk in response.iter_content(65_536):
                        raw.extend(chunk)
                        if len(raw) > limit:
                            raise PortalError("响应大小超过已配置上限")
                    return bytes(raw), response.headers
            except (requests.ConnectionError, requests.Timeout, requests.exceptions.ChunkedEncodingError) as error:
                self.log({"method": method, "url": url, "attempt": attempt, "error": type(error).__name__})
                if attempt == attempts:
                    raise PortalError(f"{urlsplit(url).path} 网络异常：{type(error).__name__}") from error
                time.sleep(2 ** attempt)
        raise PortalError("已达到请求重试上限")

    def api(self, endpoint, payload):
        raw, _ = self._request("POST", self.base + endpoint, payload)
        try:
            result = json.loads(raw)
        except (ValueError, UnicodeError) as error:
            raise PortalError("官网未返回预期的公开 JSON") from error
        if not isinstance(result, dict) or not result.get("successful") or not isinstance(result.get("resultValue"), dict):
            raise PortalError("官网未返回成功的公开数据")
        return result["resultValue"]

    def search(self, keyword, page_number):
        query = {"keyWord": keyword, "searchValue": "", "index": "1" if page_number == 1 else page_number, "size": PAGE_SIZE}
        result = self.api("searchList", query)
        try:
            total = int(result["count"])
            rows = [self.listing(row) for row in (result["searchList"] or [])]
        except (KeyError, TypeError, ValueError) as error:
            raise PortalError("网站搜索响应缺少已验证字段") from error
        if len(rows) != min(PAGE_SIZE, max(0, total - (page_number - 1) * PAGE_SIZE)):
            raise PortalError("本页行数与官网总条数不一致")
        return Page(total, rows, {"url": self.base + "searchList", "method": "POST", "json": query})

    def listing(self, row):
        notice_id = as_id(row["id"])
        menu = as_id(row["firstPageMenuId"])
        doctype = str(row["doctype"])
        if not re.fullmatch(r"[a-z-]+", doctype) or not clean(row["title"]):
            raise PortalError("公告类型或标题结构变化")
        url = self.origin + PORTALS[self.source] + f"#/doc/{doctype}/{notice_id}_{menu}"
        return {"source": self.source, "notice_id": notice_id, "channel": doctype, "url": url,
                "date": publish_day(row["noticePublishTime"]), "title": clean(row["title"]),
                "org": clean(row.get("publishOrgName"))}

    def public_attachment(self, record, result, notice):
        flag = str(result.get("fileFlag") or "0")
        if flag != "1":
            return None, "not_offered" if flag == "0" else "unsupported_public_control"
        if record["channel"] != "doci-bid":
            return None, "unsupported_public_control"
        if notice.get("NOTICE_TYPE_NAME") not in {"招标公告", "采购公告", "资格预审公告", "竞价公告"}:
            return None, "not_verified_as_public"
        notice_id = as_id(notice["ONLINE_BID_NOTICE_ID"])
        detail_id = notice.get("PURPRJ_NOTICE_DET_ID")
        parameters = {"noticeId": notice_id, "noticeDetId": as_id(detail_id) if detail_id else ""}
        url = self.base + "downLoadBid?" + urlencode(parameters)
        raw, headers = self._request("GET", url, limit=CAPS[1])
        disposition = Message()
        disposition["Content-Disposition"] = headers.get("Content-Disposition", "")
        filename = unquote(disposition.get_filename("") or "")
        if not filename or not raw or raw.lstrip().startswith(b"<"):
            raise PortalError("下载入口未返回可验证的附件")
        return (url, filename, raw), "downloaded"

    def detail(self, row):
        channel = row["channel"]
        if channel not in ROUTES:
            raise Unsupported(f"详情栏目待验证：{channel}")
        endpoint, field = ROUTES[channel]
        result = self.api(endpoint, row["notice_id"])
        notice = result.get(field)
        if not isinstance(notice, dict):
            raise PortalError("公告详情结构不可识别")
        published = clean(notice.get("PUB_TIME")) or row["date"]
        if publish_day(published) != row["date"]:
            raise PortalError("检索页与详情发布日期不一致")
        html = " ".join(str(notice.get(k) or "") for k in ("CONT", "PRJ_INTRODUCE", "CHG_NOTICE_CONT"))
        html_body, award = html_records(html)
        numbers = set(batch_numbers(html_body))
        for fields in (notice, result.get("origNotice")):
            code = clean(fields.get("PURPRJ_CODE")) if isinstance(fields, dict) else ""
            if code:
                numbers.add(code.upper())
        notes, demand, amounts, attachment_body, attachment_meta = [], [], [], "", {}
        try:
            file, status = self.public_attachment(row, result, notice)
            if file:
                url, filename, raw = file
                attachment_meta = {"filename": filename, "url": url, "bytes": len(raw),
                                   "sha256": hash_bytes(raw)}
                members, demand, amounts, attachment_body = parse_attachment(filename, raw)
                attachment_meta["members"] = members
                if not members or any(item["status"] != "parsed" for item in members):
                    status = "partial_parse"
        except AccessDenied:
            raise
        except (PortalError, ValueError, KeyError, OSError, ArithmeticError, BadZipFile) as error:
            notes.append(str(error))
            status = "attachment_error"
        body = clean(" ".join((html_body, attachment_body)))
        numbers.update(batch_numbers(attachment_body))
        packages = lot_groups(demand, award, amounts)
        title = row["title"]
        publication = {**row, "published_at": published, "numbers": sorted(numbers),
                       "stage": classify(title, channel), "round": round_label(title),
                       "buyer": clean(notice.get("BID_ORG") or notice.get("bidOrgName")),
                       "packages": packages, "awards": award, "demand": demand, "amount_fields": amounts,
                       "body_sha256": hash_bytes(body.encode()) if body else None,
                       "attachment_status": status, "attachment": attachment_meta or None,
                       "attachment_notes": notes}
        if len(numbers) == 1:
            publication["lifecycle_key"] = next(iter(numbers))
        return publication


def round_label(title):
    value = re.search(r"([二三四五六七八九十\d]+次招标|重新招标|重新采购|二次采购)", title)
    return value.group() if value else "未明示"
