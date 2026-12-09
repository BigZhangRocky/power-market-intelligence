# 南网采购公告采集器

采集器访问 [南网供应链采购公告](https://www.bidding.csg.cn/zbcg/index.jhtml) 的公开站内表单和详情页。以北京时间解释公告日期。在列表页提取公告 URL、栏目、网省和日期，在详情页解析完整标题、发布时间、采购编号、公告阶段、标包及原文限价单位。正文校验摘要与官网链接可用于复核。金额字段保留原文文本，空白、斜杠及其他标注由后续审核解释。

## 试运行

```bash
python -m pip install -r collectors/csg_procurement/requirements.txt
python collectors/csg_procurement/verify.py tests/csg-procurement/run
python collectors/csg_procurement/collect.py \
  --query 适应结算 --start 2024-10-18 --end 2024-10-18 \
  --state tests/csg-procurement/collection.sqlite \
  --output tests/csg-procurement/collection.json
```

多次传入 `--query` 可执行多关键词查询。省份及类别由 `--org`、`--category` 指定。默认关键词覆盖总调、中调和现货、调度系统相关主题，搜索结果是待复核候选。增量验证可用 `--index` 扫描近期混合采购公告索引，并按默认关键词预筛列表标题。对长标题末尾、集中采购详表及附件单独保留覆盖缺口。

## 续采和归档核对

- 同样的查询、日期范围与 SQLite 文件可继续采集。每页与页面对应的待取详情在同一事务提交。续采核对实时首页和上次记录的边界页，检测到变化时重建该查询的分页检查点，已解析记录按 URL 复用。同一份状态同一时刻由单一进程使用。
- 分页报告保留请求页 URL、站点记录总数、页号、行数、日期范围、每页详情 URL 及摘要。查询只在唯一 URL 数量与站点总数相符时标记 `all_pages`。索引模式顺序跨过日期下界时标记 `date_boundary`。页数上限、详情上限或网络/结构异常输出覆盖缺口及非零退出码。
- 同一公告 URL 合并重复查询命中。采购编号与阶段供跨公告关联。读取既有日档、历史档和采购索引后，输出 `archive_exact` 精确 URL 匹配及 `archive_number_candidates` 同编号待复核文档。同编号可能涉及不同阶段、采购轮次或标包，保留其独立公告。
- 现阶段写入路径为 `tests/csg-procurement/` 及 Actions 测试制品。验收工作流只使用仓库读取权限。正式历史及日档的发布需基于 Actions 运行证据确认后接入。

## 覆盖口径

公开采购搜索表单没有日期字段，日期范围由程序按列表日期筛选。关键词全部翻页只证明查询入口显示的结果已遍历。附件正文、零星采购独立入口和其他官方渠道尚未纳入。访问站点前检查 robots.txt。HTTP 401、403 或 429 会中止本轮站点访问，失败与覆盖状态写入结果。

[验证记录](../../tests/csg-procurement/evidence.md)

## 部署与数据目录

部署后，GitHub Actions 每日北京时间 09:17 扫描近期公告索引（含当天共 3 个自然日），10:43 分批续采 2022-01-01 至 2026-12-09 的首轮历史关键词查询，也可在 Actions 手动选择模式。主分支首次部署先启动小范围历史批次。完整的关键词集合通过后写入该范围的完成标记，定时历史批次自动跳过。手动触发仍可发起检查。变动导致续采检查点重建时，在历史模式使用有限的额外页数回放已读边界。

运行器只把新目录 `csg-procurement/` 写入私有数据分支 `csg-procurement-data`。其中 `catalog/` 以官网公告 ID 存档，`runs/` 按运行保留检索范围和逐页证据，`state/` 保存查询续采状态。已有历史和每日归档中的 URL、采购编号匹配记录可在每条公告上查看，已有归档与机器证据统计时需交叉去重。有限批次产生部分覆盖结果时，先保存证据和断点，再由 Actions 记录非成功状态。
