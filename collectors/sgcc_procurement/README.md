# 国网采购云端采集器

从 ECP2.0 和 ETP 已验证的公开站内查询接口读取公告。生产历史范围 2015-01-01 至 2026-12-09，增量默认以北京时间回看含当天三个自然日。

- 全文关键词包含电力市场、调度系统和数字化集中批次。数字化公告进入详情并解析公开 ZIP 中的货物清单，在分标、分包和需求行判断相关性。范围判断暂为机器候选。
- 收集官方链接、公告日期、采购编号、阶段、轮次以及结构化货物需求和标包，保留正文摘要哈希与附件成员哈希。项目单位、需求单位、采购人分别保留。金额字段附原表列名。
- 站点与公告 ID 为公告身份，同编号各阶段分别保存。采集状态使用 SQLite，分页通过首页及边界页核对后恢复。归档目录供后续人工核验，机器候选不直接进入正式日档或周期报告。
- 记录逐查询覆盖、分页请求、详情异常和未覆盖附件。返回 401、403、429 或访问跳转时暂停该渠道；有限重试适用于网络和服务异常。检索分页覆盖只表示本站该关键词和时段的可见结果。
- 公告正文内的表格和公开 ZIP/DOCX/XLSX 已接入。登录后文件、其他附件格式、部分栏目、公共服务平台和旧平台迁移前资料仍需核对。

```bash
python -m pip install -r collectors/sgcc_procurement/requirements.txt
python collectors/sgcc_procurement/verify.py \
  --output tests/sgcc-procurement/run --state tests/sgcc-procurement/run/resume.sqlite
python collectors/sgcc_procurement/collect.py --mode backfill --query 数字化项目 \
  --state tests/sgcc-procurement/history.sqlite --output tests/sgcc-procurement/history.json
```

[官方回归和云端验收记录](../../tests/sgcc-procurement/evidence.md)
