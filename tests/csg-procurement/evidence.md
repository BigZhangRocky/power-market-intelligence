# 南网采购采集验证记录

业务日期 2026-12-09（北京时间）。回归查询由南网官网采购公告入口提交，站内结果先于读取既有历史归档。

## 阶段一 云端浏览器

| 查询 | 站点返回 | 核验结果 |
|---|---|---|
| CG0000022001882874 | 0 条，1/1 页 | 编号通过公告正文核对 |
| 完整项目名称 | 1 条，1/1 页 | 招标公告，2024-10-18 |
| 适应结算 | 1 条，1/1 页 | 同一招标公告 |
| 电力现货 | 49 条，4 页 | “下一页”实测到末页，末页 4 条 |
| 混合采购公告索引 | 75,745 条，7,575 页 | 从第 1 页进入第 2 页，两页均展示 2026-12-09 公告 |

[目标招标公告原文](https://www.bidding.csg.cn/zbgg/1200374728.jhtml)，发布时间 2024-10-18 11:37:44，采购编号 CG0000022001882874。项目涵盖平台功能改造、日前及实时出清算法改造、申报发布改造，涉及结算运行、储能及虚拟电厂参与、信息披露和系统适配。

| 标包 | 最高投标限价（万元） |
|---|---:|
| 1 平台功能加装及改造 | 466.5713 |
| 2 日前市场出清算法功能加装及改造 | 267.6796 |
| 3 申报发布平台功能加装及改造 | 77.3420 |
| 4 实时市场出清算法功能加装及改造 | 268.4630 |
| 合计 | 1080.0559 |

## 阶段二 公开请求与解析

- 从官网混合采购公告列表表单观察到公开 GET `/dbsearch.jspx`，请求带 `channelId=309`、`types`（类别）、`org`（网省）及 `q`（关键词）。分页 URL 增加 `pageNo`，保留原筛选条件。请求返回服务器渲染的 HTML。
- 列表 HTML 提供栏目、日期、网省、短标题及详情链接。分页区域提供总条数、当前页、总页数和后续页链接。详情 HTML 提供完整标题、秒级发布时间、正文和带合并单元格的标包表。执行环境直接请求“适应结算”及详情 URL 均返回 HTTP 200 和 UTF-8 HTML，robots.txt 返回 HTTP 404。
- 查询表单公开的筛选项为类别、网省和关键词。历史公告可由查询结果翻页召回，所见表单无起止日期项。日期筛选在采集时按含起止日的区间执行。
- 代码位于 `collectors/csg_procurement/`。现场回归另验证日期排除、重复运行、暂停与分页恢复。搜索关键词命中率不代表平台公告全量覆盖。

## 阶段三与四

GitHub Actions 只读验收流程保留现场查询记录、分页证据及断点状态。正式归档、日调度和历史回填以独立的实际运行记录为准。

### 现场验收通过

- 云端开发环境 19:31:34 通过在线回归。
- [GitHub Actions 托管运行 48292082327](https://github.com/BigZhangRocky/power-market-intelligence/actions/runs/48292082327) 于 19:32 通过 GitHub 托管验收。标题与简词命中同一个独立站内搜索结果，采购编号查询仍为 0 条。4 个标包最高投标限价与官网一致。限定 2024-10-18 返回一条，限定 2024-10-19 后返回零条。重复采集的持久化公告仍有一条。“电力现货”在只读完第一页后续跑，最终依次采集 15、15、15、4 条，49 个唯一链接与站点总数一致。
- [证据制品](https://github.com/BigZhangRocky/power-market-intelligence/actions/runs/48292082327/artifacts/16277761886) 包含各轮查询的实际请求 URL、逐页覆盖 JSON、断点数据库和验收摘要。

### 独立数据分支写入通过

[历史单公告写入试验](https://github.com/BigZhangRocky/power-market-intelligence/actions/runs/48292580133) 通过，Actions 提交了 1 条机器采集公告、覆盖证据和 SQLite 状态。读回结果为历史日期 2024-10-18、1 页、1 个独立结果，覆盖记录还识别到既有历史归档中的同采购编号。

增量索引和关键词搜索的分页位置不同。预部署云端检查发现混合索引把分页放在列表外的相邻容器，修正后加入 CI 的两页索引回归。

- [增量索引窗口实测](daily-index-2026-12-09.json) 在云端执行环境从第 1 页读取到第 7 页，扫描 70 条列表行并到达 2026-12-08，核实 2026-12-09 日期窗口边界，解析 5 条候选公告。
- [GitHub Actions 第一次增量索引测试](https://github.com/BigZhangRocky/power-market-intelligence/actions/runs/48292835526) 的第 1、2 页返回不同的官网总条数，原检查判失败。现记录各页实时总数，遇索引漂移时以部分覆盖状态保留可核实条目。关键词全量查询仍要求总数和唯一 URL 数量一致。
- [手动重跑写入试验](https://github.com/BigZhangRocky/power-market-intelligence/actions/runs/48292580133/attempts/2) 显示原有目录记录保持 1 条，新增 0 条。


### 主分支部署与历史批次

- [最终只读验收](https://github.com/BigZhangRocky/power-market-intelligence/actions/runs/48293698686) 于北京时间 19:42:54 通过。两页增量索引也在托管运行器成功读取。保留 [最终验收制品](https://github.com/BigZhangRocky/power-market-intelligence/actions/runs/48293698686/artifacts/16279382498)。
- [部署 PR](https://github.com/BigZhangRocky/power-market-intelligence/pull/1) 已合并，生产工作流新增每日 09:17 增量采集和 10:43 历史批次。现有正式日档、历史档和原自动任务继续保持现状。
- [首次历史试采](https://github.com/BigZhangRocky/power-market-intelligence/actions/runs/48294212493) 查询区间为 2022-01-01 至 2026-12-09。首轮写回 8 条新增、1 条已有；从同一状态重跑又新增 8 条、保留原 9 条。两轮均完整读取“电力现货”查询的 4 页 49 条列表，详情因每轮预算 8 条而标记部分覆盖。GitHub Actions 在保存数据和断点后把运行标为非成功，以提示仍有未完成范围。
- [首轮审计](https://github.com/BigZhangRocky/power-market-intelligence/blob/csg-procurement-data/csg-procurement/runs/backfill/2026-12/2026-12-09-48294212493-1.json) 与 [续采审计](https://github.com/BigZhangRocky/power-market-intelligence/blob/csg-procurement-data/csg-procurement/runs/backfill/2026-12/2026-12-09-48294212493-2.json) 已从数据分支回读。当前目录有 17 条不同 URL，2023 至 2026 年分别有 5、9、1、2 条。2022 年和其余关键词、详情仍待后续覆盖。新数据分支暂未接入现有周期汇总。
