# power-market-intelligence
电力市场政策、行业新闻、采购信息及周期性分析知识库

## 目标
在云端持续积累公开电力市场情报，支持周、月、年分析以及专题研究。不依赖本地电脑运行。Markdown 是原始归档格式，Excel 可作为后续派生统计成果。

## 目录
| 路径 | 用途 |
|---|---|
| AGENTS.md | 所有自动任务的执行规范 |
| schemas/ | 每日记录及周期报告格式 |
| daily/policy-news/YYYY/MM/YYYY-MM-DD.md | 电力市场政策新闻日档 |
| daily/procurement/YYYY/MM/YYYY-MM-DD.md | 调度采购日档 |
| reports/weekly/YYYY-Www.md | 周报 |
| reports/monthly/YYYY-MM.md | 月报 |
| reports/yearly/YYYY.md | 年报 |
| topics/ | 专题研究 |
| indexes/ | 按月份及数据流分片的可重建索引 |
| tests/ | 读写测试（不属于正式情报） |

## 执行入口
采集任务首先阅读 [AGENTS.md](AGENTS.md) 和 [记录规范](schemas/records.md)；汇总任务同时阅读 [报告规范](schemas/reports.md)。统一业务时区 Asia/Shanghai。原始日档是事实数据源，索引仅用于加速检索。尚未启用的采集范围或缺失历史不得被视为没有新闻。

## 当前状态
- 普通对话 GitHub 创建、读取、更新已验证。
- 云端定时任务无人值守读写待验证，以 tests/ 下的实际定时测试记录为准。
- 正式采集与汇总任务尚待接入；此仓库初始化不代表任务已部署。
