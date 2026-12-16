# 电力市场情报发布模块

仅从 main 的既有日档、历史归档与周期报告生成发布内容；不检索、不修改原有采集程序/任务/归档。北京时间 12:30 发布，15:30 重试。工作日缺档时首次延后；下午允许在政策日档可用时发送显式标注缺档/部分覆盖的日报。周末南网缺档标记非计划日；国网目录不存在标记未接入。法定节假日未单独识别，按实际文件与缺档口径提示。周月年报在到期后7天内查找正式报告，按周期单独邮件发送。

## 本地/云端预览
```bash
node --test publisher/test.mjs
node publisher/render.mjs 2026-12-10 --allow-missing
```
## 两个 Pages 入口

- 项目根路径 `/` 对应 `publisher-build/site/index.html`，提供政策新闻、南网采购和国网采购。
- `/policy/` 对应 `publisher-build/site/policy/index.html`，仅包含政策新闻流中类型为政策或新闻的公开条目，独立生成搜索、分类、来源、发布日历、专题和导出范围。页面不提供跳转到完整版的链接。两个地址均为公开页面，路径不同不提供访问控制。
- `publisher/site.mjs` 从 `publisher/web/` 读取模板、样式和脚本，内嵌公开数据和静态资源。工作流只上传以上两个 HTML，预览包可解压后直接打开。不要上传 `publisher-build/mail/messages.json`、原始归档、研判、采集日志、账号或私人资料。
- 按发布日期排序，收录日期只用于筛选。最近收录取该版公开记录中的最大收录日期，不代表检索完整性。仅发布经过来源、标题、文号和日期校验的元数据与明确核准的检索别名和日期说明，链接规则见 `safeUrl`。不引入第三方脚本、登录或数据库。
- 昵称、收藏与显示偏好保存在本站当前浏览器中。共用浏览器配置会共用收藏，清除网站数据后无法恢复。两版共用政策收藏，按原文链接匹配。仅当前版本仍收录的条目会显示和导出。Markdown 或 CSV 导出本版全部收藏，忽略当前分页和筛选，按发布日期降序排列。

## 启用（默认安全关闭）
1. 在仓库 Settings → Pages 选择 Source: GitHub Actions。私有库使用 Pages 需要合适的 GitHub 套餐；网站为公开访问。不要切换整个仓库为 Public。
2. 在 Settings → Secrets and variables → Actions → Variables 添加 PAGES_ENABLED=true。若暂不希望公开则保持未设置/false。
3. 在 Secrets 中配置 SMTP_USERNAME（发件 Gmail）、SMTP_PASSWORD（应用专用密码，开启两步验证且账号允许；生产亦可后续升级 OAuth）、EMAIL_RECIPIENTS（逗号分隔的 Gmail 和163邮箱）。勿在对话/代码/日志中暴露。
4. 建立私有 publisher-state 分支（从 main 创建一次），用于 deliveries/ 持久化状态。确认 GitHub Actions 的 GITHUB_TOKEN 可写该分支。设置变量 EMAIL_ENABLED=true；否则不会连接 SMTP。
5. 在 Actions → Intelligence publisher → Run workflow 选择 `main`。`preview` 只生成公开预览，可填写北京时间日期。`pages-only` 发布当天生成的网站，日期留空。`publish` 同时执行已启用的网页和邮件发布，日期留空。`main` 上发布工作流或渲染脚本更新时会尝试重新部署网页。网页和邮件各自受对应变量控制。PR 只测试和生成公开预览。部署环境 `github-pages` 建议限制 `main`。
6. SMTP 按每个收件人分别发送，状态在 publisher-state 分支写入后再发，SMTP 接受后记 sent；已 sent 不重复发。连接/认证失败不建立发送占位，可在下一轮重试。若发送结果不确定或发送后状态写入失败，保留 claimed/uncertain，禁止自动重发，人工核实收件后才能处理状态。自动不重发已发送报告的修订版；后续需单独设计修订通知。SMTP 接受不保证收件箱最终投递。
7. 真实部署、Gmail及163实际到达验证需配置后执行。当前不配置微信，不改历史归档与现有任务。

## 2026-12-11 历史检索升级
网站不再限制最近90天；从 daily/{policy-news,procurement,sgcc-procurement}/YYYY/MM/YYYY-MM-DD.md 与 history/{policy-news,procurement,sgcc-procurement}/YYYY.md 的实际归档读取2015年以来数据（预览截至指定日期）。年度文件按发布年份校验，异常/缺失归档不作为无信息。公开数据仍只投影通过原公开规则的标题、官方链接、分类、日期；不导出原始文件、研判、机器证据及报告全文。按公告URL合并历史/每日重复记录，优先日档记录；不同公告轮次保留。历史收录日期优先逐条补录/整理日期，缺失显示未知，不使用年度文件更新时间伪造逐条日期。支持发布日期/收录日期口径、起止日期（含边界）、发布年份、分类、关键词、排序及分页；全部历史指实际已归档并符合公开规则的信息，不代表2015年以来全覆盖。邮件仍仅按原日档及到期报告发送，不将历史记录批量发送。现有 Pages 自动部署及邮件开关不变。
