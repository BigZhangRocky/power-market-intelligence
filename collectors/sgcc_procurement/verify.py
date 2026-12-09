"""Live official-source regression and small operational acceptance suite."""
import argparse
from collections import Counter
from datetime import datetime
from pathlib import Path

from collect import ZONE, open_store, sweep, write_json
from portal import Portal

TITLE = "国家电网有限公司2026年数字化项目第一次设备公开招标采购"
BATCH = "0711-26OTL05112029"
WINDOW = ("2026-04-17", "2026-06-12")
LOT_HARDWARE = "SG2617-2400-12006"
LOT_SOFTWARE = "SG2617-2300-12002"


def check(condition, message):
    if not condition:
        raise RuntimeError(message)


def by_lot(record):
    return Counter(p["lot_number"] for p in record["packages"])


def acceptance(output, state_path):
    parameters = dict(sources=("ecp",), keywords=(TITLE,), start=WINDOW[0], end=WINDOW[1],
                      page_budget=2, detail_budget=5, mode="backfill")
    output.mkdir(parents=True, exist_ok=True)

    with open_store(state_path) as db:
        run = sweep(db, **parameters)
        write_json(output / "regression-first.json", run)
        bid = next((r for r in run["records"] if r["stage"] == "招标或采购" and BATCH in r["numbers"]), None)
        win = next((r for r in run["records"] if r["stage"] == "中标或成交" and BATCH in r["numbers"]), None)
        check(bid and win, "SGCC-R001 未同时召回官网招标及中标公告")
        check(bid["body_sha256"] and win["body_sha256"] and bid["date"] == WINDOW[0] and win["date"] == WINDOW[1],
              "正文或公告时间核验失败")
        check(bid["attachment_status"] == "downloaded" and bid["attachment"]["sha256"],
              "SGCC-R001 未取得并解析公开公告附件")
        check({LOT_HARDWARE, LOT_SOFTWARE} <= set(by_lot(bid)),
              "未从实际货物清单解析出两个调度分标")
        check(any(r.get("分包编号") and r.get("项目单位") and r.get("需求单位") and
                  r.get("物资名称") and r["分标编号"] == LOT_HARDWARE for r in bid["demand"]),
              "未解析实际需求行的分包、项目单位及货物")
        check(any(r.get("项目单位") and r.get("中标人") and r.get("分标编号") == LOT_SOFTWARE for r in win["awards"]),
              "中标公告未解析出对应分标及项目单位")
        check(bid["lifecycle_key"] == win["lifecycle_key"] == BATCH and set(by_lot(bid)) <= set(by_lot(win)),
              "招标、中标没有按编号和分标关联")
        check(all(any("保证金" in k for k in r) for r in bid["amount_fields"]),
              "保证金列名未保留")
        repeat = sweep(db, **parameters)
        write_json(output / "regression-repeat.json", {
            **repeat, "records": [r["url"] for r in repeat["records"]],
        })
        check({r["url"] for r in repeat["records"]} == {r["url"] for r in run["records"]},
              "重复查询产生不同公告集合")
        check(db.execute("SELECT count(*) FROM catalog WHERE source='ecp'").fetchone()[0] == len(run["records"]),
              "同次回归产生重复的官网公告")
        excluded = sweep(db, **{**parameters, "start": "2015-01-01", "end": "2015-12-31"})
        write_json(output / "historical-filter.json", excluded)
        check(excluded["coverage_complete"] and not excluded["records"] and excluded["coverage"][0]["pages"][0]["total"],
              "采集端历史日期过滤未核验")
        etp = dict(sources=("etp",), keywords=("电力市场",), start="2015-01-01", end="2015-12-31",
                   detail_budget=1, mode="backfill")
        first = sweep(db, **etp, page_budget=1)
        second = sweep(db, **etp, page_budget=1)
        write_json(output / "etp-resume.json", {"first": first, "second": second})
        a, b = first["coverage"][0]["pages"], second["coverage"][0]["pages"]
        check(len(a) == 1 and len(b) == 2 and a[0] == b[0] and not
              set(b[0]["notice_ids"]).intersection(b[1]["notice_ids"]), "ETP 第2页或断点恢复未通过")

    logs = []
    ecp = Portal("ecp", logs.append)
    try:
        number_total = ecp.search(BATCH, 1).total
    finally:
        ecp.close()
    result = {
        "verified_at": datetime.now(ZONE).isoformat(timespec="seconds"),
        "case": "SGCC-R001", "passed": True, "batch_number": BATCH,
        "bid_url": bid["url"], "award_url": win["url"],
        "attachment_url": bid["attachment"]["url"], "attachment_sha256": bid["attachment"]["sha256"],
        "bid_lots_and_packages": dict(by_lot(bid)), "demand_rows": len(bid["demand"]),
        "award_rows": len(win["awards"]), "number_query_total": number_total,
        "etp_rows": [p["rows"] for p in b], "number_query_requests": logs,
        "unresolved": [r["url"] for r in run["records"] if
                       r["attachment_status"] not in ("not_offered", "downloaded")],
    }
    write_json(output / "acceptance.json", result)
    print(result, flush=True)
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--state", type=Path, required=True)
    args = parser.parse_args()
    acceptance(args.output, args.state)
