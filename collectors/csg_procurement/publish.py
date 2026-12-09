"""Publish collection evidence and a deduplicated notice catalog to a data checkout."""
from collections import defaultdict
from datetime import datetime
import json
from pathlib import Path
import re
import sys
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo


def write_summary(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")


def save_json(path, value):
    write_summary(path, json.dumps(value, ensure_ascii=False, indent=2, sort_keys=True) + "\n")


def main():
    root, report_file, mode, run_id = Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3], sys.argv[4]
    if mode not in {"daily", "backfill"} or not re.fullmatch(r"[0-9]+-[0-9]+", run_id):
        raise ValueError("无效的采集模式或运行编号")
    report = json.loads(report_file.read_text(encoding="utf-8"))
    today = datetime.now(ZoneInfo("Asia/Shanghai")).date().isoformat()
    outcomes = defaultdict(int)
    for record in report["records"]:
        folder, page_id = urlsplit(record["url"]).path.strip("/").split("/")
        path = root / "catalog" / record["date"][:4] / folder / (Path(page_id).stem + ".json")
        updated = json.dumps(record, ensure_ascii=False, indent=2, sort_keys=True) + "\n"
        if path.exists() and path.read_text(encoding="utf-8") == updated:
            outcomes["unchanged"] += 1
            continue
        outcomes["updated" if path.exists() else "new"] += 1
        write_summary(path, updated)
    report["outcomes"] = dict(outcomes)
    report["collected_date"] = today
    report["mode"] = mode
    # One copy of each notice in the catalog. Run evidence references its URL.
    report["records"] = [r["url"] for r in report["records"]]
    evidence = root / "runs" / mode / today[:7] / f"{today}-{run_id}.json"
    save_json(evidence, report)
    print(f"{mode} {report['start']} 至 {report['end']} | {dict(outcomes)}")
    print(f"记录 {len(report['records'])} 条，覆盖完成 {report['coverage_complete']}")


if __name__ == "__main__":
    main()
