# 界面与 AI 智能优化报告

日期：2026-12-08
工作树：`/Users/ASUS/Projects/local-poker-game-optimized`（分支 `optimize/perf-a11y`）
基线：`eea07cd`（最新主分支内容）

## 1. 界面

### 1.1 牌桌

- 游戏页默认是**纯白极简牌桌**：环形座位、中央公共牌、底池筹码堆、细描边与轻阴影；首页/生涯/统计继续使用原白底蓝调。
- 应用页头右上角新增「桌布」切换按钮：默认纯白，可一键切换到深绿毡面版本；选择会写入设置并在刷新后保留。
- 新增 `seatLayout` 纯函数：真人固定在底部，其余座位按椭圆均匀分布，2/3/5/6/8/9 人均适用。
- 座位卡片显示头像、姓名、筹码 + BB、位置（BTN/CO/UTG/SB/BB）、D/SB/BB 徽标、当前行动/全下/弃牌状态、最近行动和底牌。
- 桌面端保留已弃牌座位并灰显，手机端隐藏，兼顾桌面位置稳定和手机紧凑。
- 摊牌/结算时按 `pots.awards` 高亮获胜座位、最佳五张和派奖金额；底池与边池改为筹码堆 + 数字。
- 手机：
  - 公共牌/底池置顶，真人座位紧随其后，对手两列紧凑排列；
  - 对手隐藏暗牌、压缩筹码信息，已弃牌座位直接移除；
  - 操作栏固定底部，390×844 首屏同时可见公共牌、自己、操作栏；活跃手牌整页滚动，毡面不再被短内部滚动框裁切；
  - 摊牌/结算时所有未弃牌对手的手牌都会显示，不再只显示自己的底牌；
- 上一手回顾/手牌记录使用「第 N 手」或短编号，不再显示完整 UUID；
  - 横屏 3 列紧凑布局。
- 动效：公共牌 3D 翻牌、发牌、行动徽标、获胜 glow、行动脉冲；NORMAL/FAST/INSTANT 三档，`prefers-reduced-motion` 全关。
- 两种牌桌共用同一套布局、状态和操作栏逻辑，只切换颜色令牌；切换按钮带 `aria-pressed` 与当前主题文案。

### 1.2 操作栏

- 显示底池赔率、有效筹码 BB、跟注金额；非自己回合显示“等待 X 行动”。
- 桌面操作栏放大，恢复下注滑条；手机行动栏压缩到约 167px，不显示滑条，保留三个主操作、数字输入、1/3、1/2、2/3、1 倍底池固定按钮、加注和全下。
- 跟注按钮显示金额（可访问名仍为“跟注”），加注按钮显示“加注到 X”（可访问名仍为“加注”）。
- 桌面数字输入 + 滑条 + 1/3、1/2、2/3、1 倍底池固定按钮；手机只保留数字输入和固定按钮。
- 1440×900 桌面牌桌约 1320×600、公共牌 64×88、操作栏约 143px；9 人桌全部座位可见且无重叠。
- 公共牌翻牌/转牌/河牌使用 3D 翻面动画，前两张有轻微 stagger；INSTANT 与 reduced-motion 下关闭。
- 全下改为 `ConfirmDialog`（Escape/焦点陷阱/焦点恢复），不再使用 `window.confirm`。
- 快捷键：F 弃牌、C 过牌/跟注、R 加注、A 全下；输入框聚焦时不触发。
- 新建生涯的重置确认也迁移到同一个可访问对话框。

### 1.3 可访问性

- 座位 `aria-label` 包含姓名/筹码/状态/位置；轮到自己时通过 `aria-live="polite"` 播报。
- 全站 `:focus-visible`、44px 触控目标、按钮 hover/active 状态；弹窗焦点管理沿用并扩展到确认框。

## 2. AI 智能

### 2.1 对手画像

- 新增 `src/ai/opponentRead.ts`：从公开行动历史生成 VPIP/PFR/3-Bet/Fold-to-3-Bet/Fold-to-Bet。
- 使用 20 手先验的收缩估计，避免两三手样本被当成固定风格；置信度低于 0.25 时不启用针对性调整。
- 低难度（LV1–2）不读取对手模型，保留新手可战胜性；LV3+ 逐步启用。

### 2.2 翻前

- 偷盲参考盲注位的 VPIP；面对紧盲注更积极，面对高 3-Bet 对手更谨慎。
- 面对开池按对手 VPIP 调整跟注阈值：松开池者放宽，紧开池者收紧。
- 3-Bet 诈唬参考对手 Fold-to-3-Bet；面对高 3-Bet 对手时用更多中小对子/同花连牌继续。
- 范围宽度与难度解耦：高难度通过更好的决策而非单纯玩更多牌来体现强度。

### 2.3 翻后

- 新增翻牌 c-bet 分支：自己是翻前最后加注者、面对过牌时，按牌面干燥度、对手数量、对手 Fold-to-Bet 和难度决定是否小尺度范围下注。
- 启用 `selectBetFraction`：干燥翻牌 33%、湿润/连通牌面 75%、河牌价值 75–100%、诈唬 33–50%；`chooseRaiseTarget` 支持 `targetFraction`。
- 翻后决策加入难度技能项：高难度更愿意薄价值下注、河牌更愿意放弃边缘跟注；低难度更接近简单启发式。
- 对手高跟注率时抑制诈唬，高弃牌率时提高诈唬；对跟注站偏价值下注。

### 2.4 范围化胜率

- 新增 `src/ai/rangeEquity.ts`：按位置/翻前动作/对手画像生成 169/81 起手牌类权重。
- `boundedPublicEquity` 支持按范围做类优先、组合数加权的采样；无范围/牌冲突/异常时回退均匀采样，绝不阻塞决策。
- 范围只来自公开行动、位置和统计，不读取对手底牌或未来牌。

### 2.5 玩家画像与 AI 教练

- 新增 `src/career/playerProfile.ts`：从长期 `handStats` 与最近 `handHistory` 计算 VPIP/PFR/AF/3-Bet/Fold-to-3-Bet/WTSD，并按 6-max/短牌基准分类为紧弱、紧凶、松弱、松凶、均衡或样本不足。
- 新增 `src/career/coaching.ts`：按翻前松紧、PFR/VPIP、3-Bet、翻后弃牌率、WTSD、位置和起手牌亏损生成最多 3 条带证据与练习目标的建议；样本不足时只提示积累样本。
- 生涯页显示风格卡；统计页顶部显示 AI 教练面板，支持现金/锦标赛、标准/短牌切换。
- 完全离线、确定性生成，不上传手牌，不调用外部模型。

### 2.6 职业化策略增强

- 新增 `src/ai/boardAdvantage.ts`：根据牌面高张/低张/连牌/对子与翻前加注位置计算范围优势，调整 c-bet 频率和 33%/66% 尺度。
- 新增 `src/ai/blockers.ts`：河牌纯诈唬参考坚果同花/顺子阻断与公共牌对子风险。
- `decisionFeatures.calculateMdf` 接入翻后防守：小尺度下注和对手高激进度时提高边缘牌防守；保留强牌/坚果跟注优先。
- `opponentRead` 新增 `exploitBiasForReads`：对紧弱提高偷盲/诈唬，对松弱减少诈唬并增加价值，对松凶提高防守，调整均有上限。
- 所有风格调整仅使用当前牌桌公开行动模型；不使用玩家跨会话画像或隐藏牌。

### 2.7 难度曲线

- 新增 `exploitWeight`：LV1–2 为 0，LV3 0.35，LV4 0.6，LV5 0.9。
- 高难度不再单纯提高松凶程度；LV5 在无对手数据时保持纪律，在有数据时利用对手漏洞。

### 2.7 本轮增量修复

- 规则引擎：多次 Short All-in 的累计投入达到完整加注幅度时，重新开放已行动玩家的再加注权；加注/下注金额必须是安全整数。
- AI：MDF 改用公共上下文“下注后底池”口径；LV3–LV5 河牌面对下注时使用对手范围采样权益，并区分普通两对、非坚果强牌与坚果牌的加注/全下；有效筹码排除已弃牌玩家；降低前位开池后的过度 3-Bet，并避免用弱牌做最小再加注。
- 生涯/教练：统计基准按模式、人数、现金/锦标赛、牌桌等级调整；只把真实负收益的位置/起手牌标为漏洞；短牌只推荐合法起手牌；修复 AF、Fold-to-3-Bet、All-in Call 统计；每条建议显示样本量。
- 体验：下注预设按“跟注后底池”计算；新增近期表现/盈利曲线、AI 对手公开统计、设置页 JSON 备份导入导出。

**本轮未解决/后续项**：手牌回放仍以现有行动时间线为主，没有逐街逐步播放控件；AI 对手统计只展示公开模型，未提供跨生涯对手档案；未自动发布线上。

## 3. 量化结果

基准命令：`npm run benchmark:ai -- --hands 2000 --pairs 5000`
（6 人桌；标准/短牌各 2,000 手/难度；交叉对局使用同一副牌、LV5/LV1 座位互换的配对样本）

| 指标 | 优化前 | 优化后 |
| --- | ---: | ---: |
| 标准 LV3 Fold-to-3-Bet | 90.4% | 72.1% |
| 标准 LV5 Fold-to-3-Bet | 92.2% | 70.4% |
| 标准 LV3 C-Bet | 38.0% | 46.7% |
| 标准 LV5 C-Bet | 31.9% | 45.5% |
| 标准 LV5 VPIP | 33.3% | 28.6% |
| 短牌 LV5 VPIP | 45.7% | 39.7% |
| 短牌 LV5 Fold-to-3-Bet | 86.8% | 52.3% |
| 短牌 LV5 C-Bet | 25.4% | 41.3% |
| LV5 vs LV1 交叉对局（早期基线无对手模型 / 当前生产路径含模型） | -16.8 BB/100 | **+16.44 BB/100** |
| 非法行动/死锁/负筹码/未领取底池/筹码守恒错误 | 0 | 0 |

> 交叉对局使用 5,000 对配对样本（每对 6 人桌，等级按 3 个座位互换），
> 统计的是每个玩家位的 BB/100。早期基线未注入 `opponentModels`，当前生产路径会注入公开行动模型；
> 因此该行同时反映了策略和对手利用能力的提升，不是严格的单变量实验，也不构成对真人盈利能力的保证。

## 4. 验证

- `npm test`：**87 个测试文件、565 个测试全部通过**。
  - 新增 `tests/ai/opponentRead.test.ts`、`tests/ai/rangeEquity.test.ts`、`tests/ai/decisionQuality.test.ts`、`tests/ui/pokerTableLayout.test.tsx`。
  - 更新 `tests/ui/renderSmoke.test.tsx`、`tests/ui/responsiveLayout.test.ts`、`tests/ui/actionPanel.test.tsx`、`tests/ai/aiEngine.test.ts`、`tests/ai/decisionFeatures.test.ts`、`tests/ai/raiseStrategy.test.ts`。
- `npm run typecheck`、`npm run build` 通过。
- 生产包：369.0 KB（gzip 111.8 KB），比基线增加约 16.5 KB / 5.1 KB gzip；无新增依赖。
- Playwright 实测：1440×900、1024×768、390×844、844×390 无横向溢出/座位重叠；390×844 首屏可见公共牌、自己、操作栏；完整打完一手→结算→继续下一手→离桌返回生涯无 console 错误。

## 5. 主要文件

界面：
- `src/components/PokerTable/{PokerTable.tsx,PlayerSeat.tsx,seatLayout.ts}`
- `src/components/{ChipStack,ConfirmDialog}/`
- `src/components/{ActionPanel,PlayingCard,CommunityCards,PotDisplay}/`
- `src/pages/Game/GamePage.tsx`、`src/App.tsx`、`src/styles/theme.css`

AI：
- `src/ai/{opponentRead.ts,rangeEquity.ts,difficulty.ts,aiEngine.ts,postflopStrategyV2.ts,decisionFeatures.ts,raiseStrategy.ts}`
- `src/simulation/runSimulation.ts`（可选 `difficultyForSeat`）
- `scripts/aiQuality.ts` + `npm run benchmark:ai`

## 6. 已知取舍/后续

- 手机活跃手牌时采用固定视口 + 内部滚动的牌桌；上一手回顾在结算态展开，保证首屏操作优先。
- 窄高窗口（约 900×650）固定操作栏可能轻微遮挡最下方座位；需求列出的 1440/1024/390/844 尺寸已实测无遮挡。
- 锦标赛共享同一套 AI 改进；本轮未重做 ICM/奖金结构。
- 若后续增加四人以上“牌桌主题”或四色牌，可在现有 CSS 令牌上扩展，无需改引擎。
