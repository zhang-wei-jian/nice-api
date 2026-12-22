# Changelog

## [main] - 2026-12-22

### 智能路由：模型匹配与候选排序修正
- **匹配算法改版**（取代下方 `feat/smart-routing` 一节里的「版本号与模型系列严格匹配」）：原实现要求归一化后的 token 与版本号与榜单条目**逐个完全相等**才给分，导致带前缀、日期、量化/量化标注、大小写差异的渠道模型大量匹配不上（0 分）。现改为：模型名统一小写并去掉 `- _ 空格 / :` 等分隔符（仅保留 `a-z 0-9 .`）后，按字符重合度（Dice 系数）取最相似的榜单条目，同分取榜单分数高者；仍保留「排除词（flash/mini/nano…）两边必须一致」和「榜单型号词（gpt/gemini/glm/claude/qwen4…）必须出现在渠道名中」两条兜底约束。
- **候选排序新增版本优先级**：分数 → search 偏好 → 输出速度（路由处）→ **版本数字从大到小**（如 `6.1` 排在 `6` 前）→ 名称升序；原先同分时段只有名称字母序。
- **虚拟标签名不再进入候选**：所有已配置的智能路由标签名（`latest`、`smart`、`smart-code`、`smart-agent`、`deepseek-smart`、`gemini-smart`、`smart-gpt` 及以后新增的）不再被当成真实模型——同步写入 `model_intelligences`、路由候选解析（`ResolveIntelligenceTagCandidates`）、后台智能路由页的候选与待匹配列表（`GetIntelligenceStatus`）三处均已过滤。
- **默认品牌改为 Nice API**（显示名，沿用原版 `New API` 的大小写风格；仓库/镜像名仍为小写 `nice-api`）：后端默认 `SystemName`（`common/constants.go`）、前端兜底系统名（`web/src/helpers/utils.jsx`）、页面标题/`generator`（`web/index.html`）、启动日志（`main.go`）；页脚「设计与开发由 nice-api」链接、关于页空态仓库链接均改为 `https://github.com/zhang-wei-jian/nice-api`（控制台欢迎语按上游声明保留未动）。

## [feat/smart-routing] - 2026-12-21

基于原版 `v0.13.2`（`v0.13.2-orig`）新增 **智能路由** 功能，实现不改原版数据库表结构、可随时无损回退的动态模型标签路由。

### 新增功能
- **免 Key 排行榜同步**：默认接入 LiveBench 2.0 公开榜单，自动发现最新期号并同步模型综合分、代码分（`coding`）、智能体分（`agentic`），同时保留可选的 Artificial Analysis（需 API Key）数据源。
- **动态虚拟标签路由**：支持 `latest`、`smart`、`smart-code`、`smart-agent` 等虚拟标签，请求时自动挑选当前启用渠道中得分最高的真实模型转发；失败重试耗尽后自动顺延至下一个高分候选模型。
- **全端模型列表暴露**：同步在 `/v1/models`、游乐园 `/api/user/models` 及 `/api/channel/models_enabled` 中暴露当前可用的虚拟标签。
- **精细匹配与排序策略**：
  - 版本号与模型系列严格匹配，防止低版本（如 `gpt-6-astra`）蹭到高版本（如 `gpt-6.3-astra`）分数；
  - `-search` 后缀自动继承同型号基础模型分数，并在设置中提供「同型号优先带 search 版本」开关；
  - `mini` / `nano` / `lite` / `flash` / `haiku` 等轻量版后缀隔离，防止旗舰与轻量模型混分；
  - 未上榜的同厂商启用模型自动作为末尾兜底候选。
- **管理后台与标签可视化管理**：
  - 在左侧「管理员 → 渠道管理」下方新增 **智能路由** 菜单（普通管理员与 Root 均可使用）；
  - 支持总开关一键启停、立即同步、手动添加/锁定模型评分、查看同步日志、分页设置每页显示条数；
  - 支持直接在标签表格中点击标签编辑名称、排序维度、厂商范围（全部厂商或指定如 `OpenAI`、`Google`、`Anthropic` 等），以及添加/删除标签。
- **使用日志标识增强**：
  - 智能路由请求按实际命中模型倍率计费，日志列表自动显示星星（`Sparkles`）+ 路由（`Route`）图标；
  - 悬停气泡准确展示 **「智能路由标签:」** 与 **「实际并计费模型:」**（普通渠道重定向日志保持原样）。
- **交接文档**：在 `AGENTS.md` 末尾补充了定制架构、兼容红线与 Windows 本地构建说明。
