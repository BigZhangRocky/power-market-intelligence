# 国网采购采集实测

业务日期为 2026-12-09（北京时间）。

## 公开站内入口

| 测试 | 官网现场结果 |
|---|---|
| ECP 全文检索完整项目标题 | 匹配 3 条，分别为 2026-04-17 招标、2026-06-08 候选人公示、2026-06-12 中标 |
| ECP 全文检索“调度” | 324 条、17 页，云端浏览器进入第 2 页 |
| ECP 全文检索编号 | 页面结果表为空，完整标题可独立召回 |
| ETP 全文检索“电力市场” | 129 条、7 页，点击页码 2 后到第 2 页，并打开第 2 页官网公告 |
| 中国招标投标公共服务平台 | 云端浏览器与执行环境读取官网首页返回 HTTP 405，补充渠道待核验 |

- [ECP 招标公告](https://ecp.sgcc.com.cn/ecp2.0/portal/#/doc/doci-bid/2604175515158662_2018032700291334)
- [ECP 候选人公示](https://ecp.sgcc.com.cn/ecp2.0/portal/#/doc/doci-win/2606058379886743_2018060501171107)
- [ECP 中标公告](https://ecp.sgcc.com.cn/ecp2.0/portal/#/doc/doci-win/2606128518929893_2018060501171111)
- [ETP 第 2 页实际读取的公告](https://sgccetp.com.cn/portal/#/doc/doci-win/2025122901343331_2018060501171107)

## 正常公开请求

ECP 的公开配置和搜索页面代码使用 `/ecp2.0/ecpwcmcore//index/searchList`，ETP 使用 `/ecpwcmcore/index/searchList`。两站的匿名 POST 传 `keyWord`、`searchValue`、`index`、`size`，全文检索时 `searchValue` 为空，页面大小 20，首页 `index` 为字符串 `"1"`，翻页为页码。返回 `resultValue.count` 及 `resultValue.searchList`。已在执行环境重放 ECP 精确标题与 ETP 第 2 页并和浏览器计数对照。详情请求按栏目使用公开页面原有的 `getNoticeBid` 或 `getNoticeWin`，请求体为站内结果提供的公告 ID JSON 字符串。

ECP 招标详情的“下载公告文件”调用 `downLoadBid`，用公告详情响应给出的 `noticeId`、`noticeDetId`。云端浏览器直接打开实测到的公开下载请求收到了浏览器下载事件；云端执行环境同一请求 HTTP 200，下载为 ZIP。平台重新封装 ZIP 时会改变外层哈希，采集器也保留成员哈希。实际文件由 货物清单 XLSX、保证金应缴表 XLSX、招标公告 DOCX 组成。该 ZIP 的中央目录中文名和本地文件头采用不同编码，程序核对两者解码后相同再读取成员并保留 CRC 校验。

[公开公告附件](https://ecp.sgcc.com.cn/ecp2.0/ecpwcmcore//index/downLoadBid?noticeId=2604175515158662&noticeDetId=)

## SGCC-R001 结构化证据

| 分标 | 编号 | 标包数 | 货物清单行数 |
|---|---|---:|---:|
| 调度类硬件 | SG2617-2400-12006 | 25 | 2,343 |
| 调度类软件 | SG2617-2300-12002 | 48 | 751 |
| 通信综合数据网 | SG2617-2400-12008 | 8 | 1,335 |

批次号为 `0711-26OTL05112029`。结构化结果解析出 81 个标包和 4,429 条货物清单行。项目单位和需求单位分别取自货物清单原列。中标正文包含 81 行结果，程序按批次号、分标和包号关联。保证金保留原表列名 `应提交投标保证金（万元）`。候选公示附件、补充渠道和早期迁移资料的覆盖以各次审计为准。

历史日筛选在采集端用公告发布日期执行。日期落入 2015 年的测试条件仅验证筛选，不说明 2015 年有无原站公告。生产历史范围为 2015-01-01 至 2026-12-09。正式归档和 ChatGPT 定时任务在此项目范围内保持现状。

## 云端自动化验收

- [GitHub 托管运行 48302704869](https://github.com/BigZhangRocky/power-market-intelligence/actions/runs/48302704869) 已通过。运行器独立召回招标与最终中标公告、下载公开公告 ZIP、核对调度硬件和软件分标、解析需求行与项目单位、验证编号关联和重复运行去重。编号查询返回 0，ETP 的两次受限运行分别读到第 1 页和第 2 页，每页 20 条。对 2015 年窗口的测试确认本批 2026 年公告被排除；该测试不测旧平台库存。
- [验收制品](https://github.com/BigZhangRocky/power-market-intelligence/actions/runs/48302704869/artifacts/16285405233) 包括逐请求日志、首轮回归、重复运行、ETP 两页检查和 SQLite 状态。候选人公示期已结束，官网只显示公示结束提示。


## ETP 公开附件补验

[省电力市场绿色消纳协同机制研究](https://sgccetp.com.cn/portal/#/doc/doci-bid/2025121501597251_2018032900295987) 于 2025-12-15 发布。云端从 ETP 全文检索独立召回，在 2025-12 日期窗口解析项目编号 `NARI-XTKJ-F24-202512038`，下载官方采购公告 ZIP 并解析其中 DOCX。文件成员 SHA-256 为 `cf9119b2e1e9d804188872d7997e7a8c2a1dfbcee4ac045582752e1eab819f7f`。 [公开附件](https://sgccetp.com.cn/ecpwcmcore/index/downLoadBid?noticeId=2025121501597251&noticeDetId=)

## 部署与首次回填

- [复验运行 48303060167](https://github.com/BigZhangRocky/power-market-intelligence/actions/runs/48303060167) 通过。独立数据分支 [生产写入冒烟测试](https://github.com/BigZhangRocky/power-market-intelligence/actions/runs/48303060205) 通过，回读确认 3 条公告和审计。真实 R001 数据的重复发布测试进一步验证了外层 ZIP 哈希变化不会新增公告版本，真实字段变化会保留前版。
- [部署 PR](https://github.com/BigZhangRocky/power-market-intelligence/pull/2) 已合并。GitHub Actions 增量计划每天北京时间 09:38 执行，历史计划每天 10:55 分批执行。数据写到 `sgcc-procurement-data` 分支。首个定时增量尚未运行。
- [首次历史试采及重跑](https://github.com/BigZhangRocky/power-market-intelligence/actions/runs/48303212597) 的查询区间为 2015-01-01 至 2026-12-09。ECP“数字化项目”当次返回 326 条。首轮读取第 1 页并写入 3 条，重跑验证首页后继续到第 2 页，再写入 3 条，已有 3 条不重复写入。两轮分页和详情预算触发部分覆盖。 [首轮审计](https://github.com/BigZhangRocky/power-market-intelligence/blob/sgcc-procurement-data/sgcc-procurement/runs/bootstrap/2026-12/2026-12-09-48303212597-1.json) · [续采审计](https://github.com/BigZhangRocky/power-market-intelligence/blob/sgcc-procurement-data/sgcc-procurement/runs/bootstrap/2026-12/2026-12-09-48303212597-2.json)
- 首批记录均发布于 2026 年。早期年份和迁移资料、公共服务平台、未支持附件格式须保留为未验证范围。
