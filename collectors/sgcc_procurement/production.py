"""Run a bounded collection batch and publish evidence to a dedicated data checkout."""
import argparse
from collections import Counter
from datetime import datetime, timedelta
from gzip import GzipFile, open as gzip_open
import json
from pathlib import Path
import re
from shutil import copyfileobj
from tempfile import TemporaryDirectory

from collect import HISTORICAL, ZONE, open_store, stable_content, sweep, write_json
from portal import KEYWORDS, ORIGINS
from verify import TITLE, WINDOW

HISTORY_TERMS = ("数字化项目", "电力市场") + tuple(term for term in KEYWORDS if term not in ("数字化项目", "电力市场"))


def store_batch(target, report, run_id):
    outcomes = Counter()
    for row in report["records"]:
        path = target / "catalog" / row["date"][:4] / row["source"] / (row["notice_id"] + ".json")
        if path.exists():
            existing = json.loads(path.read_text(encoding="utf8"))
            if existing["attachment_status"] in {"not_offered", "downloaded"} and row["attachment_status"] not in {"not_offered", "downloaded"}:
                outcomes["previous_version_retained"] += 1
                continue
            if stable_content(existing) == stable_content(row):
                outcomes["unchanged"] += 1
                continue
            previous = target / "versions" / row["source"] / row["notice_id"] / (stable_content(existing) + ".json")
            write_json(previous, existing)
            outcomes["updated"] += 1
        else:
            outcomes["new"] += 1
        write_json(path, row)
    summary = {
        **report, "outcomes": dict(outcomes),
        "records": [{k: r[k] for k in ("source", "notice_id", "url", "date", "numbers", "stage")}
                    for r in report["records"]],
    }
    path = target / "runs" / report["mode"] / report["collected_date"][:7]
    write_json(path / f"{report['collected_date']}-{run_id}.json", summary)
    print(f"{report['mode']} {report['start']}–{report['end']} | {dict(outcomes)} | {len(report['records'])} 条录入审计", flush=True)


def restore(source, database):
    if source.exists():
        with gzip_open(source, "rb") as compressed, database.open("wb") as plain:
            copyfileobj(compressed, plain)


def checkpoint(database, destination):
    destination.parent.mkdir(parents=True, exist_ok=True)
    tmp = destination.with_suffix(".tmp")
    with database.open("rb") as plain, tmp.open("wb") as raw, GzipFile(
        filename="", fileobj=raw, mode="wb", mtime=0, compresslevel=6,
    ) as compressed:
        copyfileobj(plain, compressed)
    tmp.replace(destination)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output-root", type=Path, required=True)
    parser.add_argument("--run-id", required=True)
    parser.add_argument("--mode", choices=("smoke", "daily", "backfill", "bootstrap"), required=True)
    args = parser.parse_args()
    if not re.fullmatch(r"[0-9]+-[0-9]+", args.run_id):
        parser.error("无效的 Actions 运行编号")
    target = args.output_root
    now = datetime.now(ZONE).date()
    cursor_path = target / "state" / "history-cursor.json"
    cursor = None
    if args.mode == "smoke":
        sources, terms, tag, window, pages, details = ("ecp",), (TITLE,), "smoke", WINDOW, 2, 5
    elif args.mode in ("backfill", "bootstrap"):
        cursor = json.loads(cursor_path.read_text())["next"] if cursor_path.exists() else 0
        if args.mode == "bootstrap":
            sources, terms, tag, pages, details = ("ecp",), (HISTORY_TERMS[0],), "history-0", 1, 3
        else:
            groups = [HISTORY_TERMS[i:i+4] for i in range(0, len(HISTORY_TERMS), 4)]
            slot = cursor % (len(groups) * len(ORIGINS))
            source = tuple(ORIGINS)[slot // len(groups)]
            sources, terms = (source,), groups[slot % len(groups)]
            tag, pages, details = f"history-{slot}", 4, 5
        window = HISTORICAL
    else:
        sources, terms, tag = tuple(ORIGINS), KEYWORDS, f"daily-{now:%Y-%m}"
        window = (now - timedelta(days=2)).isoformat(), now.isoformat()
        pages, details = 2, 3
    snapshot = target / "state" / f"{tag}.sqlite.gz"
    with TemporaryDirectory() as temp:
        database = Path(temp) / "state.sqlite"
        restore(snapshot, database)
        db = open_store(database)
        try:
            report = sweep(db, sources=sources, keywords=terms, start=window[0], end=window[1],
                           page_budget=pages, detail_budget=details,
                           mode="daily" if args.mode == "daily" else "backfill")
        finally:
            db.close()
        checkpoint(database, snapshot)
    report["mode"] = args.mode
    if args.mode == "backfill":
        write_json(cursor_path, {"next": cursor + 1, "updated": now.isoformat()})
    store_batch(target, report, args.run_id)
    return 0 if report["coverage_complete"] else 2


if __name__ == "__main__":
    raise SystemExit(main())
