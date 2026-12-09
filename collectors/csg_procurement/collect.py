"""Collect public notices into a resumable store, with per-query coverage evidence."""
import argparse
from datetime import datetime, timedelta, date
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import sqlite3
from zoneinfo import ZoneInfo

from portal import AccessDenied, INDEX, ORIGIN, Portal, PortalError, detail, listing, search_url

DEFAULT_KEYWORDS = (
    "南网总调", "南方总调", "中调", "电力调度控制中心", "调度控制中心",
    "电力现货", "电力市场", "辅助服务", "市场运营", "OCS", "EMS",
    "调度自动化", "OMS", "调度云", "安全校核", "潮流计算",
    "双活", "安可", "信创", "人工智能", "优化求解", "仿真",
)
DEFAULT_ORGS = (
    "南方电网公司", "广东电网公司", "广西电网公司", "云南电网公司",
    "贵州电网公司", "海南电网公司", "深圳供电局有限公司",
)
ARCHIVE_URL = re.compile(r"https://www\.bidding\.csg\.cn/[^/\s]+/\d+\.jhtml")
ARCHIVE_NUMBER = re.compile(r"\bCG[0-9]{12,}\b", re.I)


def encode(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True)


def digest(value):
    return sha256(encode(value).encode()).hexdigest()


def open_store(path):
    db = sqlite3.connect(path, timeout=10)
    db.row_factory = sqlite3.Row
    db.executescript("""
        CREATE TABLE IF NOT EXISTS pages (
            query TEXT, number INTEGER, evidence TEXT,
            PRIMARY KEY (query, number)
        );
        CREATE TABLE IF NOT EXISTS pending (
            query TEXT, number INTEGER, url TEXT, listing TEXT,
            PRIMARY KEY (query, number, url)
        );
        CREATE TABLE IF NOT EXISTS notices (
            url TEXT PRIMARY KEY, record TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS attempts (
            query TEXT PRIMARY KEY, status TEXT NOT NULL, message TEXT
        );
    """)
    return db


def page_evidence(page, url):
    dates = [r["date"] for r in page.rows]
    urls = [r["url"] for r in page.rows]
    if len(urls) != len(set(urls)):
        raise PortalError("同页出现重复公告 URL")
    return {
        "url": url, "next": page.next_url, "page": page.page, "pages": page.pages,
        "total": page.total, "rows": len(dates), "earliest": min(dates, default=None),
        "latest": max(dates, default=None), "urls": urls, "signature": digest(page.rows),
    }


def set_attempt(db, key, status, message=None):
    with db:
        db.execute("INSERT OR REPLACE INTO attempts VALUES (?,?,?)", (key, status, message))


def collect_pages(db, portal, key, source, args):
    cached = [json.loads(r[0]) for r in db.execute(
        "SELECT evidence FROM pages WHERE query=? ORDER BY number", (key,)
    )]
    previously_seen = len(cached)
    first_page = listing(portal.html(source), source)
    first = page_evidence(first_page, source)
    if cached and first == cached[0] and len(cached) > 1:
        boundary = cached[-1]["url"]
        actual = page_evidence(listing(portal.html(boundary), boundary), boundary)
        if actual != cached[-1]:
            cached = []
    elif cached and first != cached[0]:
        cached = []
    if not cached:
        with db:
            db.execute("DELETE FROM pages WHERE query=?", (key,))
            db.execute("DELETE FROM pending WHERE query=?", (key,))
    url = cached[-1]["next"] if cached else source
    visited = {item for page in cached for item in page["urls"]}
    seen_dates = [page["earliest"] for page in cached if page["earliest"]]
    drifting = (sum(page["rows"] for page in cached) != len(visited) or
                any(page["total"] != first["total"] or page["pages"] != first["pages"] for page in cached))
    if args.index and seen_dates and seen_dates[-1] < args.start:
        return "partial_date_boundary" if drifting else "date_boundary"
    budget = args.max_pages
    if args.replay_page_budget and not cached:
        budget += min(previously_seen, args.replay_page_budget)
    for _ in range(budget):
        if not url:
            break
        page = first_page if url == source else listing(portal.html(url), url)
        evidence = page_evidence(page, url)
        if page.page != len(cached) + 1:
            raise PortalError("翻页顺序变化")
        changed = page.total != first["total"] or page.pages != first["pages"]
        overlap = bool(visited.intersection(evidence["urls"]))
        if (changed or overlap) and not args.index:
            raise PortalError("搜索分页总数变化或跨页重复，无法验证完整性")
        drifting = drifting or changed or overlap
        dates = [row["date"] for row in page.rows]
        if args.index and (dates != sorted(dates, reverse=True) or
                           seen_dates and dates and dates[0] > seen_dates[-1]):
            raise PortalError("公告索引日期排序变化，无法推断历史边界")
        with db:
            db.execute("INSERT INTO pages VALUES (?,?,?)", (key, page.page, encode(evidence)))
            db.executemany("INSERT OR IGNORE INTO pending VALUES (?,?,?,?)", (
                (key, page.page, row["url"], encode(row)) for row in page.rows
                if args.start <= row["date"] <= args.end and (not args.org or row["org"] == args.org)
                and (not args.index or any(word.casefold() in row["title"].casefold()
                                           for word in DEFAULT_KEYWORDS))
            ))
        cached.append(evidence)
        visited.update(evidence["urls"])
        if dates:
            seen_dates.append(min(dates))
        url = page.next_url
        if args.index and dates and min(dates) < args.start:
            return "partial_date_boundary" if drifting else "date_boundary"
    if url:
        return "partial_page_budget" if drifting else "page_budget"
    if args.index and drifting:
        return "partial_all_pages"
    if len(visited) != first["total"]:
        raise PortalError(f"已见 {len(visited)} 个唯一链接，站点公布 {first['total']} 条")
    return "all_pages"


def collect_details(db, portal, key, max_details):
    failures = []
    rows = db.execute("""
        SELECT DISTINCT p.url, p.listing FROM pending p
        LEFT JOIN notices n ON p.url=n.url
        WHERE p.query=? AND n.url IS NULL
        ORDER BY p.url LIMIT ?
    """, (key, max_details + 1)).fetchall()
    for item in rows[:max_details]:
        try:
            record = detail(portal.html(item["url"]), json.loads(item["listing"]))
        except AccessDenied:
            raise
        except (PortalError, OSError, UnicodeError, ValueError) as error:
            failures.append({"url": item["url"], "error": str(error)})
            continue
        with db:
            db.execute("INSERT OR IGNORE INTO notices VALUES (?,?)", (item["url"], encode(record)))
    return failures, len(rows) > max_details


def load_archive(root):
    by_url, by_number = {}, {}
    for pattern in ("daily/procurement/**/*.md", "history/procurement/**/*.md",
                    "indexes/**/*procurement*.md"):
        for path in root.glob(pattern):
            relative = path.relative_to(root).as_posix()
            for section in re.split(r"(?m)^###\s+", path.read_text(encoding="utf-8")):
                for url in ARCHIVE_URL.findall(section):
                    by_url.setdefault(url, set()).add(relative)
                for number in ARCHIVE_NUMBER.findall(section):
                    by_number.setdefault(number.upper(), set()).add(relative)
    return by_url, by_number


def output_records(db, keys, archive):
    by_url, by_number = load_archive(archive)
    records = {}
    for key in keys:
        rows = db.execute("""
            SELECT DISTINCT n.record FROM pending p JOIN notices n ON p.url=n.url WHERE p.query=?
        """, (key,))
        for row in rows:
            r = json.loads(row[0])
            url = r["url"]
            if url not in records:
                exact = by_url.get(url, set())
                candidates = {path for number in r["numbers"] for path in by_number.get(number, ())}
                r["archive_exact"] = sorted(exact)
                r["archive_number_candidates"] = sorted(candidates - exact)
                records[url] = r
    return sorted(records.values(), key=lambda r: (r["published_at"], r["url"]), reverse=True)


def parse_args():
    parser = argparse.ArgumentParser(description=__doc__)
    today = datetime.now(ZoneInfo("Asia/Shanghai")).date()
    parser.add_argument("--start", default=(today - timedelta(days=2)).isoformat())
    parser.add_argument("--end", default=today.isoformat())
    parser.add_argument("--query", action="append", default=[])
    parser.add_argument("--index", action="store_true", help="scan the mixed announcements index")
    parser.add_argument("--category", choices=("", "货物", "工程", "服务"), default="")
    parser.add_argument("--org", choices=("", *DEFAULT_ORGS), default="")
    parser.add_argument("--max-pages", type=int, default=30, help="new pages per query per run")
    parser.add_argument("--replay-page-budget", type=int, default=0,
                        help="additional replay pages if a live list changes while resuming")
    parser.add_argument("--max-details", type=int, default=50, help="new detail requests per query per run")
    parser.add_argument("--state", type=Path, required=True)
    parser.add_argument("--archive", type=Path, default=Path("."))
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    if args.start != date.fromisoformat(args.start).isoformat() or args.end != date.fromisoformat(args.end).isoformat():
        parser.error("日期格式为 YYYY-MM-DD")
    if args.start > args.end or min(args.max_pages, args.max_details) < 1 or args.replay_page_budget < 0:
        parser.error("日期范围和分页预算无效")
    if args.index and (args.category or args.query):
        parser.error("公告索引模式不使用站内搜索关键词或类别参数")
    return args


def main():
    args = parse_args()
    args.state.parent.mkdir(parents=True, exist_ok=True)
    sources = [ORIGIN + INDEX] if args.index else [
        search_url(query, args.org, args.category)
        for query in dict.fromkeys(args.query or DEFAULT_KEYWORDS)
    ]
    coverage = []
    keys = []
    db = open_store(args.state)
    portal = None
    blocked = False
    for source in sources:
        key = digest([source, args.start, args.end, args.org])
        keys.append(key)
        failures = []
        try:
            if blocked:
                raise AccessDenied("同一运行此前收到访问限制")
            if portal is None:
                portal = Portal()
            status = collect_pages(db, portal, key, source, args)
            failures, detail_budget = collect_details(db, portal, key, args.max_details)
            if (detail_budget or failures) and not status.startswith("partial_"):
                status = "partial_" + status
            set_attempt(db, key, status)
        except (PortalError, OSError, UnicodeError, ValueError) as error:
            blocked = isinstance(error, AccessDenied)
            set_attempt(db, key, "blocked" if blocked else "failed", str(error))
        attempt = db.execute("SELECT status,message FROM attempts WHERE query=?", (key,)).fetchone()
        pages = [json.loads(row[0]) for row in db.execute(
            "SELECT evidence FROM pages WHERE query=? ORDER BY number", (key,)
        )]
        coverage.append({"source": source, **dict(attempt), "pages": pages, "detail_failures": failures})
        print(f"{attempt['status']} | {len(pages)} 页 | {source} | {attempt['message'] or ''}", flush=True)
    records = output_records(db, keys, args.archive)
    output = {
        "start": args.start, "end": args.end, "timezone": "Asia/Shanghai",
        "records": records, "coverage": coverage,
        "coverage_complete": all(r["status"] in ("all_pages", "date_boundary") for r in coverage),
        "archive_exact_count": sum(bool(r["archive_exact"]) for r in records),
        "archive_review_count": sum(bool(r["archive_number_candidates"]) for r in records),
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    temporary = args.output.with_suffix(args.output.suffix + ".tmp")
    temporary.write_text(json.dumps(output, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    os.replace(temporary, args.output)
    db.close()
    return 0 if output["coverage_complete"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
