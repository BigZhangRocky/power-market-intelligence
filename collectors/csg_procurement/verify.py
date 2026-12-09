"""Live regression. Discovery always starts at the site's keyword form."""
from datetime import datetime
from decimal import Decimal
import json
from pathlib import Path
import sqlite3
import subprocess
import sys
from zoneinfo import ZoneInfo

NUMBER = "CG0000022001882874"
TITLE = "南网总调南方区域电力现货市场技术支持系统适应结算运行功能加装及改进项目"
PUBLISHED = "2024-10-18 11:37:44"
CEILINGS = tuple(map(Decimal, ("466.5713", "267.6796", "77.3420", "268.4630")))
HERE = Path(__file__).resolve().parent


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def run(output, name, state, *arguments, expected_exit=0):
    output_file = output / f"{name}.json"
    result = subprocess.run([
        sys.executable, str(HERE / "collect.py"), "--state", str(state),
        "--output", str(output_file), *arguments,
    ], check=False)
    require(result.returncode == expected_exit, f"{name} 采集退出码 {result.returncode}")
    return json.loads(output_file.read_text(encoding="utf-8"))


def regression(output, state):
    day = PUBLISHED[:10]
    scope = ["--start", day, "--end", day]
    first = run(output, "regression-first", state, *scope, "--query", TITLE,
                "--query", "适应结算", "--query", NUMBER)
    narrow, short, number = first["coverage"]
    require(narrow["pages"][0]["total"] == short["pages"][0]["total"] == 1,
            "完整标题或简化关键词结果数量变化")
    require(narrow["pages"][0]["urls"] == short["pages"][0]["urls"],
            "两种检索方式的结果不一致")
    require(len(first["records"]) == 1, "两次命中后应生成一条去重记录")
    row = first["records"][0]
    require(NUMBER in row["numbers"] and row["published_at"] == PUBLISHED and row["title"].startswith(TITLE)
            and row["channel"] == "招标公告", "核心公告正文与回归条件不符")
    require(len(row["packages"]) == 4, "标包解析数量不符")
    require(tuple(Decimal(p["ceiling"]["value_text"]) for p in row["packages"]) == CEILINGS
            and all("万元" in p["ceiling"]["column"] for p in row["packages"]), "最高投标限价不符")
    repeat = run(output, "regression-repeat", state, *scope, "--query", "适应结算")
    require(repeat["records"] == first["records"], "同一状态重复采集产生额外或变化记录")
    with sqlite3.connect(state) as db:
        require(db.execute("SELECT count(*) FROM notices").fetchone()[0] == 1,
                "持久化状态存在重复记录")
    filtered = run(output, "date-exclusion", state, "--start", "2024-10-19", "--end", "2024-10-19",
                   "--query", "适应结算")
    require(not filtered["records"] and filtered["coverage"][0]["pages"][0]["total"] == 1,
            "采集端历史日期过滤失效")
    return row["url"], number["pages"][0]["total"]


def verify_pagination(output, state):
    # Historical date with no in-scope detail; still exercise every live list page.
    parameters = ("--start", "1900-01-01", "--end", "1900-01-01", "--query", "电力现货")
    initial = run(output, "pagination-interrupted", state, *parameters, "--max-pages", "1",
                  expected_exit=1)["coverage"][0]
    require(initial["status"] == "page_budget" and len(initial["pages"]) == 1, "分页暂停证据缺失")
    final = run(output, "pagination-resumed", state, *parameters)["coverage"][0]
    pages = final["pages"]
    require(final["status"] == "all_pages" and len(pages) > 1 and pages[-1]["next"] is None,
            "未完整到达最后一页")
    require(pages[0] == initial["pages"][0], "期间列表首页变化，无法核实断点续采")
    return [p["rows"] for p in pages]


def main():
    output = Path(sys.argv[1])
    output.mkdir(parents=True, exist_ok=True)
    state = output / "resume.sqlite"
    url, number_rows = regression(output, state)
    counts = verify_pagination(output, state)
    index = run(output, "daily-index-pagination", state, "--index", "--start", "1900-01-01",
                "--end", "1900-01-01", "--max-pages", "2", expected_exit=1)["coverage"][0]
    require(index["status"] in ("page_budget", "partial_page_budget")
            and [p["page"] for p in index["pages"]] == [1, 2],
            "增量公告索引两页检查失败")
    result = {
        "validated_at": datetime.now(ZoneInfo("Asia/Shanghai")).isoformat(timespec="seconds"),
        "notice_url": url, "number_search_total": number_rows,
        "pagination_rows_per_page": counts,
        "verified": ["title_recall", "keyword_recall", "number_association", "package_ceilings",
                     "date_filter", "dedup", "resume", "pagination_totals", "daily_index_pagination"],
    }
    (output / "acceptance.json").write_text(
        json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(json.dumps(result, ensure_ascii=False))


if __name__ == "__main__":
    main()
