# Changelog

## [main] - 2027-01-01

### 智能路由：三栏连线工作台改版与逻辑修复
- **全新三栏连线工作台（`RefFlowWorkbench.jsx`、`RefFlowWorkbench.css`、`IntelligenceSetting.jsx`）**：
  - 将原「表格 + 弹窗」升级为「路由标签 → 路由规则 → 候选队列」三栏 SVG 连线工作台，直观呈现首选/顺延/备用路由关系；
  - 新增 per-tag **模型禁用（`disabled_models`）** 与 **独立顺延上限（`max_candidates`）**（`TagRule` 可选字段，完全兼容旧配置）：右侧候选队列支持行内开关屏蔽、状态筛选（全部 / 生效中 / 已禁用 / 备用）、一键「全部启用」、行尾展示当前维度分数，以及非预设顺延上限显示；
  - 左侧路由标签无可用模型时，右侧计数 `0` 自动标红提示（悬停提示“当前无可用模型”）；
  - 后端 `GetBoundChannelsByModelsMap`（`model/model_meta.go`）补充渠道 `id` 并按 `channels.id` 排序，`IntelligenceStatus` 返回模型绑定渠道列表。
- **数据与交互逻辑修复**：
  - **手动改分保留榜单元数据**：新增 `model.UpdateManualModelIntelligence`，手动改分仅更新分数字段与 `manual_locked`，不再清空 `matched_source_name` / `matched_source_slug` / `creator`，弹窗同步带回原 `output_speed`；
  - **统一状态页与实际路由排序**：`service/intelligence_sync.go` 抽取公共 `compareCandidate` 比较函数，补齐状态页 `sortScored` 缺失的 `output_speed` 排序级；
  - **tags 服务端校验**：`setting/intelligence_setting/config.go` 修复非法 JSON 降级为逗号拆分的缺陷，新增 `ValidateTagRulesRaw` 在保存前拒绝非法 JSON、空标签或重名标签；
  - **前端状态与防误触**：全局设置弹窗改用独立草稿（取消不污染主状态）；候选开关采用串行队列 + 行内禁用防连点覆盖；修改排序维度不再误固化 `custom_order`；榜单删除增加二次确认；标签重命名改为回车/确认提交（失焦取消）。
- **页面布局与中文文案调整**：
  - `PageLayout.jsx` 与 `pages/Intelligence/index.jsx` 优化智能路由页面全屏无内边距展示；
  - `zh-CN.json`、`zh-TW.json` 将「操练场」调整为「对话」（对应功能分组调整为「对话和聊天功能」）。

## [main] - 2026-12-25

### 界面优化
- **操练场（Playground）布局与交互改版**：
  - `PageLayout.jsx` 隐藏 `/console/playground` 底部版权栏，锁定一屏高度无多余外层滚动；
  - 借鉴 `AIStudio2API` 风格重写中间对话区（`ChatArea.jsx`）：去除 Semi `<Chat>` 气泡嵌套，改为居中限宽 `1000px` 的通栏文档式轮次排版（悬停显示边框与操作胶囊）、48px 极简顶部工具栏、空状态交错上浮动画与悬停霓虹流光边框、圆角 `12px` 悬浮输入框（模型选择器移至输入框外右上角）；
  - 右侧「运行设置」（`SettingsPanel.jsx`、`Playground/index.jsx`）默认折叠收起，改为常驻 DOM 的 `width/opacity` 平滑伸缩侧边栏；
  - 「思考过程」（`ThinkingContent.jsx`）改用克制细边框卡片，并改为常驻 DOM + `grid-template-rows` 平滑展开/收起过渡；修复错误消息与浅色主题用户消息白字不可见问题（`MessageContent.jsx`），同步优化等待首字 loading 样式；
  - 补全操练场移动端适配（`ChatArea.jsx`、`Playground/index.jsx`）：改用 `100dvh` 与安全区留白、保留精简顶部栏（移除遮挡输入区的浮动球）、`@media (hover: none)` 触屏常显操作胶囊、移动端运行设置遮罩点击关闭及调试层暗黑主题适配；
  - 新增本地多会话历史记录（`configStorage.js`、`usePlaygroundState.js`、`ChatArea.jsx`、`Playground/index.jsx`）：工具栏左上角精简为「历史记录」与「新对话」两个按钮，支持弹窗切换/单删/清空历史会话；每次进入操练场默认开启空白新对话，自动过滤空对话防止历史列表污染；自动无损迁移旧版单条 `playground_messages` 且支持坏数据降级与容量溢出自动淘汰最旧会话；
  - 隐藏智能路由页面底部版权栏（`PageLayout.jsx`）：将 `/console/intelligence` 加入 `cardProPages` 列表，消除页面底部多余滚动；
  - 优化操练场图片发送体验（`ChatArea.jsx`、`Playground/index.jsx`）：支持免开关直接 `Ctrl+V` 粘贴、拖拽或点击左下角图标选图并自动转为 Base64，输入框顶部显示缩略图预览与单张移除按钮，发送后自动清空；移除输入框底部快捷键提示文字；
  - 优化操练场快捷按钮漫反射流光与层叠层级（`ChatArea.jsx`）：移除按钮自身亮边，保留背景背光漫反射并将旋转周期调至 `10s`、显隐过渡调至 `0.35s`（对齐 AI Studio `ModelEmptyState.vue`）；入场动画移至 `.ais-starters` 并加 `isolation: isolate`、移除 `li` 的 `z-index: 10`，彻底修复光晕覆盖邻居按钮的层叠问题。

### 问题修复
- **修复普通管理员新建渠道时「获取模型列表」报权限错误**：移除 `router/api-router.go` 中 `POST /api/channel/fetch_models` 多余的 `middleware.RootAuth()`，与同路由组 `/channel` 的 `AdminAuth()`（含 `GET /fetch_models/:id`、新建/编辑渠道）保持一致，普通用户仍被 `AdminAuth()` 拦截。

## [main] - 2026-12-22

### 智能路由：模型匹配与候选排序修正
- **匹配算法改版（2-gram Dice + `0.70` 门槛）**（取代下方 `feat/smart-routing` 一节里的「版本号与模型系列严格匹配」）：模型名统一小写并去掉 `- _ 空格 / :` 等分隔符（仅保留 `a-z 0-9 .`）后，按**相邻两字符（2-gram / bigram）重合度（Sørensen–Dice 系数）**匹配榜单条目，并设置最低相似度门槛 `minModelMatchSimilarity = 0.70`（低于门槛视为未匹配，0 分排在队尾兜底），同分取榜单分数高者。仍保留「排除词（flash/mini/nano…）两边必须一致」和「榜单型号词（gpt/gemini/glm/claude/qwen4…）必须出现在渠道名中」两条约束。相较单字符袋，2-gram 保留了字符顺序，解决了 `gemini-auto`（0.53）、`smart-gemini`（0.55）等无版本号泛称误配到 `gemini-4-carbon` 抢占榜首的问题。
- **候选排序新增版本优先级**：分数 → search 偏好 → 输出速度（路由处）→ **版本数字从大到小**（如 `6.1` 排在 `6` 前）→ 名称升序；原先同分时段只有名称字母序。
- **虚拟标签名不再进入候选**：所有已配置的智能路由标签名（`latest`、`smart`、`smart-code`、`smart-agent`、`deepseek-smart`、`gemini-smart`、`smart-gpt` 及以后新增的）不再被当成真实模型——同步写入 `model_intelligences`、路由候选解析（`ResolveIntelligenceTagCandidates`）、后台智能路由页的候选与待匹配列表（`GetIntelligenceStatus`）三处均已过滤。
- **默认品牌改为 Nice API**（显示名，沿用原版 `New API` 的大小写风格；仓库/镜像名仍为小写 `nice-api`）：后端默认 `SystemName`（`common/constants.go`）、前端兜底系统名（`web/src/helpers/utils.jsx`）、页面标题/`generator`（`web/index.html`）、启动日志（`main.go`）；页脚「设计与开发由 nice-api」链接、关于页空态仓库链接均改为 `https://github.com/zhang-wei-jian/nice-api`（控制台欢迎语按上游声明保留未动）。
- **智能路由后台界面与多厂商筛选改版**：
  - 后端 `IntelligenceStatus` 新增 `enabled_models`，前端可准确区分榜单模型与当前启用渠道模型；
  - 「模型排行」改为按榜单模型聚合成一行，列顺序调整为「排行榜」在前、「渠道模型名」在后；已匹配的渠道模型以绿色 Tag 高亮展示，多个模型折叠为 `+N` 并在悬停 `Popover` 中列出全部；未匹配显示灰色「未匹配」；
  - 排名 `#1`/`#2`/`#3` 采用阶梯暗黑配色（`#111827` / `#374151` / `#6b7280`），`#1` 左上角悬浮金色皇冠图标，统一排名标签宽度以对齐模型名；移除冗余的「速度(t/s)」与「来源」列；
  - 「当前标签」中「虚拟标签」改名「模型标签」，移除冗余的「当前冠军模型」与「得分」两列；修复厂商范围 Tag 使用 AntD 颜色名 `geekblue` 导致不显示底色的问题（改为 Semi UI 原生 `indigo`）；
  - 为「综合智力 / 代码 / 智能体」补充对应图标（`Brain` / `Code2` / `Bot`），并将「添加评分」按钮移至排行榜 `Tabs` 右侧；
  - 「厂商范围」支持多选（`Select` 多选，沿用 `creator` 字段以逗号分隔存储，空值仍表示全部厂商，兼容旧配置），后端 `ResolveIntelligenceTagCandidates` 与 `GetIntelligenceStatus` 两处同步支持多厂商匹配。
- **候选队列拖拽排序、手动锁定与交互优化**：
  - 引入 `@dnd-kit/core`、`@dnd-kit/sortable`、`@dnd-kit/utilities`，支持在「当前标签 → 顺延候选队列」直接拖拽调整模型顺序，松手即保存并实时生效；
  - 新增 `TagRule.custom_order`：手动拖拽过的标签自动显示橙色「手动」锁标与重置按钮（`RotateCcw`），榜单同步不覆盖手动顺序，已下线模型自动跳过、新模型追加在末尾；编辑标签**修改厂商范围时自动清空 `custom_order`**，只改标签名时保留；
  - 移除密密麻麻的 6 点 `GripVertical` 图标，改为悬停/拖动时柔和的 RGB 流光边框动画（`conic-gradient` 旋转）；
  - 新增 `intelligence_setting.max_display_candidates`（设置弹窗「队列显示数量」，`1–100`，默认 `8`），取代此前写死的前 8 个截断；超出时显示 `+N` 提示，「顺延候选上限」最大可设调至 `20`；
  - 「模型排行」Tab 增加搜索框（同时匹配榜单名与渠道模型名）和「仅看已匹配」开关；
  - 顶部同步状态新增红/绿/灰小圆点（失败/成功/未同步），悬停显示 `last_sync_msg`；
  - 排行榜 `#2`、`#3` 标签改为与 `#1`（`#111827`）同色系的半透明深灰渐变（`rgba(17,24,39,0.72)` / `0.48`），自然过渡至 `#4+` 默认样式。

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
