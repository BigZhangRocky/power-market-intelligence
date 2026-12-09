"""Public HTML forms and pages observed on the CSG procurement portal."""
from dataclasses import dataclass
from http.client import HTTPException
import re
from hashlib import sha256
import time
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qs, urlencode, urljoin, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener
from urllib.robotparser import RobotFileParser

from bs4 import BeautifulSoup

ORIGIN = "https://www.bidding.csg.cn"
SEARCH = "/dbsearch.jspx"
INDEX = "/zbcg/index.jhtml"
AGENT = "PowerMarketIntelligence"
DETAIL_PATH = re.compile(r"^/[^/]+/[0-9]+\.jhtml$")
INDEX_PATH = re.compile(r"^/zbcg/index(?:_[0-9]+)?\.jhtml$")
PAGINATION = re.compile(r"共\s*(\d+)\s*条记录\s*(\d+)\s*/\s*(\d+)\s*页")
DATE = re.compile(r"\d{4}-\d{2}-\d{2}")
PUBLICATION = re.compile(r"发布时间\s*[：:]\s*(\d{4}-\d{2}-\d{2}(?:\s+\d{2}:\d{2}:\d{2})?)")
NUMBER = re.compile(r"(?:采购|招标|项目|询价|谈判)(?:项目)?(?:编号|编码)\s*[：:]?\s*([A-Z0-9][A-Z0-9_/-]{5,})", re.I)
STAGES = {"zbgg": "招标", "fzbgg": "非招标采购", "zbhxrgs": "公示", "lbgga": "流标"}


class PortalError(RuntimeError):
    pass


class AccessDenied(PortalError):
    pass


def portal_url(url, base=ORIGIN):
    result = urljoin(base, url)
    parsed = urlsplit(result)
    if parsed.scheme != "https" or parsed.netloc != urlsplit(ORIGIN).netloc:
        raise PortalError("链接离开南网采购公开站点")
    return result


class SameOriginRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return super().redirect_request(req, fp, code, msg, headers, portal_url(newurl))


class Portal:
    def __init__(self):
        self.opener = build_opener(SameOriginRedirect())
        self.last_request = 0.0
        self.delay = 1.0
        self.robots = RobotFileParser(ORIGIN + "/robots.txt")
        try:
            body, _ = self._request(self.robots.url)
        except HTTPError as error:
            if error.code not in (404, 410):
                raise
            self.robots.allow_all = True
        else:
            self.robots.parse(body.splitlines())
            self.delay = max(self.delay, self.robots.crawl_delay(AGENT) or 0)
            rate = self.robots.request_rate(AGENT)
            if rate:
                self.delay = max(self.delay, rate.seconds / rate.requests)

    def _request(self, url):
        for attempt in range(3):
            time.sleep(max(0, self.last_request + self.delay - time.monotonic()))
            self.last_request = time.monotonic()
            try:
                request = Request(url, headers={"User-Agent": AGENT, "Accept": "text/html, text/plain"})
                with self.opener.open(request, timeout=35) as response:
                    raw = response.read(12_000_001)
                    if len(raw) > 12_000_000:
                        raise PortalError("公开页面超过允许的响应大小")
                    charset = response.headers.get_content_charset() or "utf-8"
                    return raw.decode(charset), response.url
            except HTTPError as error:
                if error.code in (401, 403, 429):
                    raise AccessDenied(f"公开站点返回 HTTP {error.code}，已停止本次访问") from error
                if attempt == 2 or error.code not in (500, 502, 503, 504):
                    raise
            except (URLError, TimeoutError, HTTPException):
                if attempt == 2:
                    raise
            time.sleep(2 ** (attempt + 1))

    def html(self, url):
        url = portal_url(url)
        if not self.robots.can_fetch(AGENT, url):
            raise AccessDenied("robots.txt 禁止访问请求路径")
        body, resolved = self._request(url)
        if urlsplit(resolved).path != urlsplit(url).path:
            raise AccessDenied("采购公开页面跳转到其他路径")
        return BeautifulSoup(body, "html.parser")


@dataclass(frozen=True)
class Listing:
    rows: list
    total: int
    page: int
    pages: int
    next_url: str | None


def search_url(keyword, org="", category=""):
    return f"{ORIGIN}{SEARCH}?" + urlencode(
        {"channelId": 309, "types": category, "org": org, "q": keyword}
    )


def listing(soup, url):
    container = soup.select_one(".List2")
    if container is None:
        raise PortalError("公告列表容器缺失")
    pagination = container.find_next_sibling(class_="fenye") if INDEX_PATH.fullmatch(urlsplit(url).path) else container
    if pagination is None:
        raise PortalError("列表缺失独立分页区域")
    footer = PAGINATION.search(pagination.get_text(" ", strip=True))
    if not footer:
        raise PortalError("公告分页计数缺失")
    total, page, pages = map(int, footer.groups())
    expected = int(parse_qs(urlsplit(url).query).get("pageNo", ["1"])[0])
    if (match := re.fullmatch(r"/zbcg/index_(\d+)\.jhtml", urlsplit(url).path)):
        expected = int(match[1])
    if not 1 <= page <= pages or page != expected:
        raise PortalError(f"请求第 {expected} 页，实际返回 {page}/{pages} 页")
    rows = []
    for item in container.select("ul > li"):
        meta = item.select_one(".Right")
        if meta is None:
            continue
        date_node = meta.select_one(".Gray")
        date = date_node.get_text(strip=True) if date_node else ""
        channel = meta.select_one("a")
        link = item.select_one('a[target="_blank"][href]')
        if not DATE.fullmatch(date) or not channel or not link:
            raise PortalError("列表条目缺失日期、栏目或详情链接")
        target = portal_url(link["href"], url)
        path = urlsplit(target).path
        if not DETAIL_PATH.fullmatch(path):
            raise PortalError("详情链接格式变化")
        rows.append({
            "url": ORIGIN + path, "date": date, "title": link.get_text(" ", strip=True),
            "channel": channel.get_text(strip=True),
            "org": item.select_one(".Blue").get_text(strip=True) if item.select_one(".Blue") else "",
        })
    if (total == 0 and rows) or (total > 0 and not rows):
        raise PortalError("分页计数与列表行不一致")
    next_link = pagination.find("a", string=lambda text: text and text.strip() == "下一页")
    next_url = portal_url(next_link["href"], url) if next_link and next_link.get("href") else None
    if bool(next_url) != (page < pages):
        raise PortalError("分页尾部与下一页链接不一致")
    if next_url:
        target = urlsplit(next_url)
        query = parse_qs(target.query, keep_blank_values=True)
        current = parse_qs(urlsplit(url).query, keep_blank_values=True)
        if target.path == SEARCH and urlsplit(url).path == SEARCH:
            if query.pop("pageNo", []) != [str(page + 1)]:
                raise PortalError("搜索页未按顺序翻页")
            current.pop("pageNo", None)
            if query != current:
                raise PortalError("翻页链接改变了搜索条件")
        elif not (INDEX_PATH.fullmatch(urlsplit(url).path) and
                  target.path == f"/zbcg/index_{page + 1}.jhtml"):
            raise PortalError("下一页离开已验证的查询入口")
    return Listing(rows, total, page, pages, next_url)


def table_rows(table):
    """Expand row/column spans before matching values to header columns."""
    occupied = {}
    for y, row in enumerate(table.find_all("tr")):
        x = 0
        for cell in row.find_all(["td", "th"], recursive=False):
            while (y, x) in occupied:
                x += 1
            text = cell.get_text("", strip=True)
            for dy in range(int(cell.get("rowspan", 1))):
                for dx in range(int(cell.get("colspan", 1))):
                    occupied[y + dy, x + dx] = text
            x += int(cell.get("colspan", 1))
        if x or (y, 0) in occupied:
            width = max(col for line, col in occupied if y == line) + 1
            yield [occupied.get((y, col), "") for col in range(width)]


def packages(content):
    result = []
    for table in content.find_all("table"):
        names = limits = estimates = None
        for row in table_rows(table):
            if any(re.fullmatch(r"标包(?:编号及)?名称|标包|包名称|标段名称", cell) for cell in row):
                names = next(i for i, cell in enumerate(row)
                             if re.fullmatch(r"标包(?:编号及)?名称|标包|包名称|标段名称", cell))
                limits = next((i for i, cell in enumerate(row) if "最高" in cell and "限价" in cell), None)
                estimates = next((i for i, cell in enumerate(row) if "预计采购金额" in cell), None)
                units = {key: row[key] for key in (limits, estimates) if key is not None}
                continue
            if names is None or names >= len(row) or not row[names]:
                continue
            record = {"name": row[names]}
            for key, label in ((limits, "ceiling"), (estimates, "estimate")):
                if key is not None and key < len(row):
                    record[label] = {"value_text": row[key], "column": units[key]}
            if record not in result:
                result.append(record)
    return result


def detail(soup, row):
    title_node = soup.select_one(".s-content h1.s-title")
    date_node = soup.select_one(".s-content .s-date")
    content = soup.select_one(".s-content .Content")
    if title_node is None or date_node is None or content is None:
        raise PortalError("公告正文结构缺失")
    title = title_node.get_text(" ", strip=True)
    published = PUBLICATION.search(date_node.get_text(" ", strip=True))
    if not published or published[1][:10] != row["date"]:
        raise PortalError("详情发布时间缺失或与列表日期不一致")
    for node in content.select("script, style"):
        node.decompose()
    inline = content.get_text("", strip=True)
    if not inline:
        raise PortalError("公告正文为空")
    numbers = sorted(set(match.upper().strip("/") for match in NUMBER.findall(inline)))
    attachments = []
    for link in content.select("a[href]"):
        href = link["href"]
        if href and not href.startswith(("#", "javascript:", "mailto:", "tel:")):
            # 保存公开原文入口的附件名称，避免写出下载签名和临时令牌。
            attachments.append("已发现公开正文链接")
    category = urlsplit(row["url"]).path.split("/")[1]
    stage = row["channel"]
    if any(word in title for word in ("澄清", "变更", "更正", "延期")):
        stage = "变更"
    elif any(word in title for word in ("流标", "采购失败", "招标失败", "采购终止", "招标终止")):
        stage = "流标或终止"
    elif any(word in title for word in ("候选人", "成交候选")):
        stage = "候选"
    elif any(word in title for word in ("中标", "成交")):
        stage = "中标"
    else:
        stage = STAGES.get(category, stage)
    return {
        **row, "title": title, "published_at": published[1], "numbers": numbers,
        "stage": stage, "stage_group": f"{numbers[0]}|{stage}" if len(numbers) == 1 else None,
        "packages": packages(content), "attachment_labels": attachments,
        "body_sha256": sha256(inline.encode()).hexdigest(),
    }
