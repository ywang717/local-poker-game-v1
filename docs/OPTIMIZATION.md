# 性能与可用性优化记录

日期：2026-12-08
基线：`eea07cd`（与 GitHub 当前主分支内容一致；`local-poker-game-v2-4` 是更早的 `feature/v2-4-hand-statistics` 分支）
验证环境：macOS / Node 24 / Chrome

## 1. 发现并修复的问题

### 1.1 对手模型在每手结算时全量重放，复杂度 O(n²)

`src/App.tsx` 通过 `buildPlayerModels(career.handHistory)` 生成 AI 对手模型，而 `career.handHistory` 最多保留 10,000 手。原实现每处理一条公开行动都会：

- 复制 `seenHands`、`vpipSeenHands`、`pfrSeenHands` 三个不断增长的数组；
- 对每个行动执行一次 `includes` 去重，最坏情况下每次都是 O(n)；
- 对每个行动再扫描一次同一条街的历史（`slice(0, index).some(...)`）。

10,000 手 × 24 个行动下，单次重建约 **4.3 秒**，并且会在每次结算 `recordHand` 后同步执行，直接冻结主线程。

修复：`src/ai/playerModel.ts`

- 使用 `Set` 做手牌去重，重放时不再复制数组；
- 用每街 `Set<playerId>` 增量维护“此前是否有人加注”，去掉重复扫描；
- 历史按“最旧 → 最新”重放，`recentActions` 现在保留最近 50 条行动（原先实际保留的是最旧的一批，且该字段目前未被 AI 读取）；
- `recordObservedAction` 的不可变 API 保持不变。

结果：10,000 手重建 **4,303 ms → 约 53 ms**（约 80 倍），行动计数与旧实现逐项一致（新增回归测试）。

### 1.2 旧存档补算起手牌统计也是 O(n²)

`mergeHandStatsFacts` 每次都用 `findIndex` 在已有数组中查找，`ensureHandStatsFromHistory` 和 `normalizeCareer` 会对整段历史逐手调用它。10,000 手时约 **385 ms**，且发生在加载存档的同步路径上。

修复：`src/career/handStats.ts` 新增 `mergeHandStatsFactBatch`（一次建 Map、线性合并），旧存档补算改为批量合并；同时 `normalizeCareer` 只做一次 `structuredClone`，不再重复深拷贝 `handHistory`、`handStats`。

结果：10,000 手补算 **385 ms → 约 58 ms**；浏览器中 10,000 手生涯首次加载从约 **815 ms 降到约 300 ms**（修复 1.1 之前还会额外叠加 4 秒以上）。

### 1.3 加注金额默认是 0，主按钮不可用

行动面板的金额输入初始为 `0`，导致轮到自己时“加注”按钮是灰的，玩家必须先点“1/3 底池”等快捷按钮或手动输入才能加注；跨手、跨街时旧金额还可能残留成非法值。

修复：`src/components/ActionPanel/ActionPanel.tsx`

- 每次新的决策点（新一手 / 新街 / 合法加注区间变化）自动填入最小合法加注额；
- 输入框允许清空后重新输入，不再强制跳回 0；
- 支持在输入框内按 Enter 提交；
- 修正了 `<label>` 包裹 `<button>` 的非法嵌套，改为 `htmlFor` 关联与独立按钮组；
- 加注按钮增加“加注到 X”的 `title`。

### 1.4 牌桌行动标记重复扫描

`PokerTable` 对每个座位都执行两次 `[...actionHistory].reverse().find(...)`。改为每次渲染构建一次 `Map<playerId, ActionRecord>`，并顺带把底池派奖的 `flatMap/filter/reduce` 改成单次循环。

### 1.5 弹窗缺少焦点管理

昵称、短牌说明、牌型大小、现金买入四个弹窗没有焦点陷阱，Escape 不能关闭（部分弹窗），关闭后焦点也不会回到触发按钮。

修复：新增 `src/components/useDialogFocus.ts`，统一处理：

- 打开时聚焦第一个可交互元素；
- Tab / Shift+Tab 在弹窗内循环；
- Escape 关闭；
- 关闭后把焦点还给触发元素。

### 1.6 重复的 `levelForBigBlind`

`App.tsx`、`game/gameEngine.ts`、`storage/migrations.ts` 各有一份盲注到牌桌等级的映射。统一为 `src/career/tableLevels.ts` 的 `levelForBigBlind`，迁移层保留“未知值按 50 处理”的旧行为。

## 2. 量化结果

| 场景 | 优化前 | 优化后 |
| --- | --- | --- |
| 10,000 手重建 AI 对手模型 | 约 4,303 ms | 约 53 ms |
| 10,000 手补算起手牌统计 | 约 385 ms | 约 58 ms |
| 10,000 手生涯首次打开（Chrome，含页面加载） | 数秒（仅模型就 4 秒以上） | 约 300 ms |
| 默认加注金额 | 0（按钮禁用） | 最小合法加注额 |
| 生产包体积 | 352.5 KB（gzip 106.7 KB） | 354.4 KB（gzip 107.3 KB） |

新增的 1.9 KB 主要来自弹窗焦点管理；没有引入新依赖。

## 3. 验证

- `npm test`：**493 个测试全部通过**（原 485 个 + 新增 8 个；后续界面/AI 优化后当前为 529 个，详见 [UI-AI-OPTIMIZATION.md](./UI-AI-OPTIMIZATION.md)）。
- 新增 `tests/ai/playerModelHistory.test.ts`：与旧实现逐项比对 120 手计数、检查 `recentActions` 顺序、10,000 手重放性能门禁（< 1.5 s）。
- 新增 `tests/ui/actionPanel.test.tsx`：默认最小加注、快捷下注、Enter 提交、非法小数、跨手重置，以及买入弹窗的初始焦点 / Escape / Tab 循环 / 焦点恢复。
- `npm run typecheck`、`npm run build` 通过。
- Chrome 1440×900 与 390×844 实机检查：轮到自己时输入框自动填入最小加注，移动端布局正常，弹窗 Escape 可关闭。

## 4. 修改文件

- `src/ai/playerModel.ts`
- `src/career/handStats.ts`
- `src/career/tableLevels.ts`
- `src/storage/migrations.ts`
- `src/storage/saveSystem.ts`
- `src/components/ActionPanel/ActionPanel.tsx`
- `src/components/PokerTable/PokerTable.tsx`
- `src/components/CashBuyInModal/CashBuyInModal.tsx`
- `src/components/HandRankingGuide/HandRankingGuide.tsx`
- `src/components/useDialogFocus.ts`（新增）
- `src/pages/Home/HomePage.tsx`
- `src/pages/TableSelect/TableSelectPage.tsx`
- `src/App.tsx`
- `src/game/gameEngine.ts`
- `tests/ai/playerModelHistory.test.ts`（新增）
- `tests/ui/actionPanel.test.tsx`（新增）

## 5. 后续可选项

- 把 `saveCareer` 的整段历史写入改为增量写入，减少每手结算时的 IndexedDB 序列化开销。
- 牌桌目前会把已弃牌座位直接隐藏（CSS 里已有 `player-seat--folded` 样式但未使用），可评估改为灰显以稳定桌面布局。
- 统计页与 `buildPlayerModels` 都可进一步做跨手增量缓存；当前 10,000 手在 50–60 ms 量级，暂未继续优化。
