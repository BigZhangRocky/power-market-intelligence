"""Collect public ECP/ETP procurement results with durable page and notice checkpoints."""
import argparse
from datetime import date, datetime, timedelta
from hashlib import sha256
import json
from pathlib import Path
import sqlite3
from zoneinfo import ZoneInfo

from portal import AccessDenied, KEYWORDS, ORIGINS, PAGE_SIZE, Portal, PortalError, Unsupported

ZONE = ZoneInfo("Asia/Shanghai")
HISTORICAL = ("2015-01-01", "2026-12-09")


def encode(data):
    return json.dumps(data, ensure_ascii=False, sort_keys=True)


def write_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_suffix(path.suffix + ".tmp")
    temp.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    temp.replace(path)


def digest(value):
    return sha256(encode(value).encode()).hexdigest()


def stable_content(record):
    item = record.copy()
    if item.get("attachment"):
        # The site regenerates the outer ZIP with timestamps. Member hashes remain evidence.
        item["attachment"] = {k: v for k, v in item["attachment"].items() if k not in {"sha256", "bytes"}}
    return digest(item)


def open_store(path):
    path.parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(path, timeout=10)
    db.row_factory = sqlite3.Row
    db.executescript("""
        CREATE TABLE IF NOT EXISTS pages (
            scope TEXT, number INTEGER, summary TEXT, PRIMARY KEY (scope, number)
        );
        CREATE TABLE IF NOT EXISTS queue (
            scope TEXT, source TEXT, notice_id TEXT, row TEXT,
            PRIMARY KEY (scope, source, notice_id)
        );
        CREATE TABLE IF NOT EXISTS catalog (
            source TEXT, notice_id TEXT, version TEXT, record TEXT, verified_day TEXT, complete INTEGER,
            PRIMARY KEY (source, notice_id)
        );
        CREATE TABLE IF NOT EXISTS versions (
            source TEXT, notice_id TEXT, version TEXT, record TEXT,
            PRIMARY KEY (source, notice_id, version)
        );
    """)
    return db


def summarize(number, page):
    dates = [row["date"] for row in page.rows]
    return {"page": number, "total": page.total, "rows": len(page.rows), "request": page.request,
            "first_day": min(dates, default=None), "last_day": max(dates, default=None),
            "notices": [row["url"] for row in page.rows], "signature": digest(page.rows),
            "notice_ids": [row["notice_id"] for row in page.rows]}


def saved_pages(db, scope):
    return [json.loads(row[0]) for row in db.execute(
        "SELECT summary FROM pages WHERE scope=? ORDER BY number", (scope,))]


def scan(db, portal, scope, keyword, start, end, budget):
    cached = saved_pages(db, scope)
    original_count = len(cached)
    first = portal.search(keyword, 1)
    reset = cached and summarize(1, first) != cached[0]
    if len(cached) > 1 and not reset:
        last = cached[-1]["page"]
        reset = summarize(last, portal.search(keyword, last)) != cached[-1]
    if reset:
        with db:
            db.execute("DELETE FROM pages WHERE scope=?", (scope,))
        cached = []
        # Replay the previous depth plus at most one new bounded batch when the live index moved.
        budget += min(original_count, 20)
    total = first.total
    last_page = max(1, (total + PAGE_SIZE - 1) // PAGE_SIZE)
    ids = {n for summary in cached for n in summary["notice_ids"]}
    offset = len(cached)
    for number in range(offset + 1, min(last_page, offset + budget) + 1):
        page = first if number == 1 else portal.search(keyword, number)
        if page.total != total:
            raise PortalError("站点总条数在分页过程中变化，保留已采页")
        summary = summarize(number, page)
        page_ids = set(summary["notice_ids"])
        if ids.intersection(page_ids) or len(page_ids) != len(page.rows):
            raise PortalError("出现重复公告 ID，无法核实当前分页边界")
        with db:
            db.execute("INSERT INTO pages VALUES (?,?,?)", (scope, number, encode(summary)))
            db.executemany("INSERT OR IGNORE INTO queue VALUES (?,?,?,?)", (
                (scope, portal.source, row["notice_id"], encode(row))
                for row in page.rows if start <= row["date"] <= end
            ))
        ids.update(page_ids)
        cached.append(summary)
    if len(cached) < last_page:
        return "page_budget"
    if len(ids) != total:
        raise PortalError("已读公告数与官网总数不一致")
    return "all_pages"


def persist(db, record, today):
    source, notice_id = record["source"], record["notice_id"]
    version = stable_content(record)
    complete = record["attachment_status"] in {"not_offered", "downloaded"}
    before = db.execute("SELECT version,record,complete FROM catalog WHERE source=? AND notice_id=?",
                        (source, notice_id)).fetchone()
    with db:
        db.execute("INSERT OR IGNORE INTO versions VALUES (?,?,?,?)",
                   (source, notice_id, version, encode(record)))
        if before and before["complete"] and not complete:
            return "previous_version_retained"
        if before and before["version"] == version:
            db.execute("UPDATE catalog SET verified_day=? WHERE source=? AND notice_id=?",
                       (today, source, notice_id))
            return "unchanged"
        db.execute("INSERT OR REPLACE INTO catalog VALUES (?,?,?,?,?,?)",
                   (source, notice_id, version, encode(record), today, complete))
    return "updated" if before else "new"


def details(db, portal, scope, today, budget, mode):
    refresh = today if mode == "daily" else ""
    pending = db.execute("""
        SELECT q.row FROM queue q LEFT JOIN catalog c
          ON q.source=c.source AND q.notice_id=c.notice_id
        WHERE q.scope=? AND (c.source IS NULL OR c.verified_day < ? OR (c.complete=0 AND c.verified_day < ?))
        ORDER BY (c.source IS NOT NULL), q.notice_id LIMIT ?
    """, (scope, refresh, today, budget + 1)).fetchall()
    outcomes, problems = {}, []
    for item in pending[:budget]:
        row = json.loads(item["row"])
        try:
            record = portal.detail(row)
            event = persist(db, record, today)
            outcomes[event] = outcomes.get(event, 0) + 1
        except AccessDenied:
            raise
        except (PortalError, ValueError, KeyError, OSError) as error:
            problems.append({"url": row["url"], "error": str(error), "status": "unsupported" if isinstance(error, Unsupported) else "failed"})
    return outcomes, problems, len(pending) > budget


def scoped_records(db, keys):
    result = {}
    for key in keys:
        for row in db.execute("""
            SELECT c.record FROM queue q JOIN catalog c ON (q.source=c.source AND q.notice_id=c.notice_id)
            WHERE q.scope=?
        """, (key,)):
            record = json.loads(row[0])
            result[(record["source"], record["notice_id"])] = record
    return sorted(result.values(), key=lambda r: (r["date"], r["source"], r["notice_id"]), reverse=True)


def sweep(db, *, sources, keywords, start, end, page_budget, detail_budget, mode, today=None):
    today = today or datetime.now(ZONE).date().isoformat()
    coverage, events, keys, errors = [], [], [], []
    for source in sources:
        def log(event):
            events.append({"source": source, **event})

        portal = None
        try:
            portal = Portal(source, log)
            for keyword in keywords:
                key = digest([source, keyword, start, end])
                keys.append(key)
                item = {"source": source, "keyword": keyword, "robots": portal.robots_state}
                coverage.append(item)
                try:
                    item["list_status"] = scan(db, portal, key, keyword, start, end, page_budget)
                    item["outcomes"], item["detail_errors"], item["detail_budget"] = details(
                        db, portal, key, today, detail_budget, mode)
                    item["unresolved_details"], item["unresolved_attachments"] = map(int, db.execute("""
                        SELECT count(*) FILTER (WHERE c.source IS NULL),
                               count(*) FILTER (WHERE c.complete=0)
                        FROM queue q LEFT JOIN catalog c ON q.source=c.source AND q.notice_id=c.notice_id
                        WHERE q.scope=?
                    """, (key,)).fetchone())
                except AccessDenied:
                    item["list_status"] = "blocked"
                    raise
                except (PortalError, ValueError) as error:
                    item.update(list_status="failed", error=str(error))
                finally:
                    item["pages"] = saved_pages(db, key)
                    print(source, keyword, item.get("list_status"), len(item["pages"]), flush=True)
        except AccessDenied as error:
            errors.append({"source": source, "status": "blocked", "error": str(error)})
        finally:
            if portal:
                portal.close()
    records = scoped_records(db, keys)
    complete = (not errors and len(coverage) == len(sources) * len(keywords) and
                all(x["list_status"] == "all_pages" and not x.get("detail_budget") and
                    not x.get("detail_errors") and not x.get("unresolved_details") and
                    not x.get("unresolved_attachments") for x in coverage))
    return {"start": start, "end": end, "collected_date": today, "mode": mode,
            "coverage_complete": complete, "records": records, "coverage": coverage, "requests": events,
            "source_errors": errors, "uncovered_sources": ["中国招标投标公共服务平台、旧平台迁移前缺少验证"]}


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--state", type=Path, required=True)
    ap.add_argument("--output", type=Path, required=True)
    ap.add_argument("--source", action="append", choices=ORIGINS)
    ap.add_argument("--query", action="append")
    ap.add_argument("--start", type=date.fromisoformat)
    ap.add_argument("--end", type=date.fromisoformat)
    ap.add_argument("--mode", choices=("daily", "backfill"), default="daily")
    ap.add_argument("--max-pages", type=int, default=3)
    ap.add_argument("--max-details", type=int, default=5)
    args = ap.parse_args()
    now = datetime.now(ZONE).date()
    defaults = HISTORICAL if args.mode == "backfill" else ((now - timedelta(days=2)).isoformat(), now.isoformat())
    start = args.start.isoformat() if args.start else defaults[0]
    end = args.end.isoformat() if args.end else defaults[1]
    if start > end or min(args.max_pages, args.max_details) <= 0:
        ap.error("日期范围或请求预算无效")
    with open_store(args.state) as db:
        result = sweep(db, sources=tuple(dict.fromkeys(args.source or ORIGINS)),
                       keywords=tuple(dict.fromkeys(args.query or KEYWORDS)), start=start, end=end,
                       page_budget=args.max_pages, detail_budget=args.max_details, mode=args.mode)
    write_json(args.output, result)
    return 0 if result["coverage_complete"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
