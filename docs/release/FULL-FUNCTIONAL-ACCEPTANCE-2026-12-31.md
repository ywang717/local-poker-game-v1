# Local Poker Game 全量功能验收

2026-12-30 至 12-31，macOS ARM，Node 24.21.0，npm 11.19。独立工作区 `fix/acceptance-1230`。基线为 `origin/main` 的 `9f2b85aaec65e862148762f89600ea6a2037e745`。收尾时 Git HTTPS 连接超时，GitHub API 复查 main 仍为该 SHA。旧分支和原验收记录均保留。

**结论**　本地发布检查通过。最终浏览器矩阵共 120 项，119 PASS，0 FAIL，1 NOT RUN。WebKit 的 Playwright 断网指令触发引擎内部错误。另以停止本地源站的方式验证，两种引擎均成功刷新并读取生涯。本轮只在本地验证和提交。

- 测试隔离提交 `1d21a1477dd7abca5f62dc41908b79ab07dbceef`
- 受测代码提交 `e1f0b3a094f5dc1302653ddc9e1f3e58a6971cec`
- [测试摘要与失败记录](functional-evidence/2026-12-31/checks.txt) · [默认测试文件清单](functional-evidence/2026-12-31/default-files.txt) · [浏览器主矩阵](functional-evidence/2026-12-31/browser.json) · [补充矩阵](functional-evidence/2026-12-31/browser-extra.json)

## 基线与复测

| 检查 | 修改前 | 修改后 |
|---|---|---|
| npm ci | PASS，16 项审计告警 | PASS，0 项审计告警 |
| npm run typecheck | PASS | PASS |
| npm test | 89 文件，579 PASS | 90 文件，589 PASS |
| npm run test:ai | 27 文件，157 PASS | 27 文件，159 PASS |
| npm run test:cash-buyin | 4 文件，26 PASS | 4 文件，26 PASS |
| npm run test:tournament | 6 文件，21 PASS | 6 文件，21 PASS |
| npm run test:simulation:smoke | 1 文件，3 PASS | 1 文件，3 PASS |
| npm run build，Pages 子路径 | PASS，预缓存 8 项，458.97 KiB | PASS，预缓存 8 项，453.41 KiB |
| 本地生产构建浏览器 | 115 PASS，0 FAIL，1 NOT RUN | 119 PASS，0 FAIL，1 NOT RUN |

专项与默认测试有重叠，不相加。基线与修复阶段分别执行一次发布 Smoke。最后针对回车键的修改重跑了类型检查、完整默认测试、构建和两个浏览器矩阵，未重复运行无关的模拟。

- AI 完成标准、短牌各 LV2 至 LV5 六人桌，每格 100 手，共 800 手。规则完成两模式各 2、6、9 人桌，每格 100 手，共 600 手。Mini 锦标赛两模式各 10 场，共 20 场，均只有一名冠军，重新买入 0 次。
- 各组检查的死锁、非法行动、负筹码、未领取底池、筹码守恒错误均为 0。连续牌桌退款不平会直接抛错，本轮未触发。未把缺少独立计数的指标推算为全局零值。
- 默认发现清单没有审计副本、发布 Smoke 和 14K 完整矩阵。放入一份会直接报错的临时审计测试后默认检查仍通过。专项命令能单独发现发布和完整矩阵文件。没有删除已有测试或改动工作流。

## 复现、修复与回归

先补用例，首轮 9 项失败，奖励重载另 1 项失败。首批定向复测 7 文件 68 项通过，补充复测 3 文件 22 项通过，最终以默认测试及浏览器矩阵为准。

| 问题与根因 | 修改与验证 |
|---|---|
| 30 → 39 → 跟至 39 → 51。累积增量把所有座位的加注权一起重开，还修改了最小加注额 | 按每人本街投入计算其面对的差额。原加注者可加至 71，跟到 39 的玩家只能弃牌或跟注。保留历史累积重开标志。见 raiseRightsRegression |
| 翻牌圈首个不足一大盲的全下也被当成完整下注 | 只有足额增量才改变最小加注幅度。已过牌者不能因这次小额下注重新加注 |
| 单挑大盲不足额时仍按整注行动 | 5/10 盲注下大盲仅有 4 时直接发完牌，仅有 7 时只需补差 2。多人桌的完整大盲起注规则保留 |
| AI 将开池前平跟算入新价格的跟注人数，且按全下前余额漏算已投盲注 | 提价时重置人数，识别等价的最大额加注与全下跟注。以公开剩余筹码加已投入恢复有效深度。引擎实走 5 + 95 等场景通过 |
| 弹层打开时文档级快捷键仍可能提交操作 | 有模态层时拦截牌桌快捷键。两引擎打开短牌提示，按 F、C、Escape 后行动历史不变 |
| 最大加注及耗尽筹码的跟注可绕过全下确认 | 鼠标和键盘共用确认操作。浏览器脚本也显式接受耗尽筹码的跟注，保留取消后未出牌断言 |
| 回车打开确认框后，同次按键触发新焦点上的取消按钮 | 浏览器先复现两次超时。阻止输入框回车的默认点击，保留输入法组合键。[修复前事件](functional-evidence/2026-12-31/enter-before.log) · [修复后事件](functional-evidence/2026-12-31/enter-after.log) |
| 沙盒每手奖励在手牌去重逻辑之外另行发放 | 记录 Hand ID 与奖励共用同一生涯更新。重挂结算页时原余额会从 40,000 变为 70,000，修复后保持 40,000。两引擎刷新存档回归通过 |
| 短牌提示遗漏 A 的来源限制 | 现金桌、锦标赛和牌型弹层均明确只有公共牌 A 能作 A6789 低端。原牌型引擎、边池、派奖逻辑不变 |
| 临时副本参与测试发现，现金桌异步更新和无效滚动干扰日志 | Vitest 保留默认排除项并排除审计和构建目录。异步等待纳入 React act，页面仅有滚动偏移时回顶。基线 4 次 act 警告和 23 次 scrollTo 报错，最终日志两者均为 0 |

首次生产复测两项短牌九人桌失败的截图均显示“确认全下”。旧脚本尝试点击遮罩后的跟注按钮。更新测试动作后标准和短牌的整手、下一手和离桌均通过。后续新增回车用例识别并修复了独立的浏览器缺陷。

## 功能范围与证据

| 模块 | 结果 | 实际覆盖 |
|---|---|---|
| 生涯与资金 | PASS | 创建昵称、10,000 初始资金、刷新、取消重置、牌桌解锁和余额限制、离桌退款、输光重买与破产保护 |
| 牌桌及 AI 姓名 | PASS | 两种模式 × 7 桌型 × 5 等级共 70 组组件与数据检查。浏览器覆盖每种人数的姓名和入桌显示，2、6、9 人实际走完对局和下一手。七人桌不开放 |
| 规则 | PASS | 庄盲顺序、短码、四街、河牌行动、摊牌、主池与边池、平分、未跟注退款、标准与短牌排序、私人 A 听牌限制 |
| AI | PASS | 公开信息边界、位置、跟注与再加注、全下、多人胜率、性格、河牌和短牌。未对整体频率调参 |
| 操作与设置 | PASS | 弃牌、过牌、跟注、下注、加注、全下、非法金额、快捷数额、暂停、三档速度、弹层、设置重载、音效开关。声音通过 Web Audio 启动计数核验 |
| 现金桌存档 | PASS | 预留、取消、上限、零筹码、应用、重复交易、失败重试和即时 AI 等待原子提交。浏览器检查 Pending 重载、退出后资金及损坏存档回退 |
| 锦标赛 | PASS | 两模式真实报名、无补码入口、淘汰、升盲、单挑、退出、快进和冠军去重。冠军与第四名采用固定局面。报名 5,000，夺冠奖金 50,000，净收益 45,000，未夺冠无奖励 |
| 回顾 | PASS | 每页 20 手，浏览器 45 条样本跨页同步详情。组件覆盖历史缺名、姓名保存、部分获胜、加注到与本次投入、退款和冠军姓名。完整历史上限 10,000 |
| 统计 | PASS | 两玩法五手固定样本获胜、平分、输牌、弃牌、部分获胜各一手，净额 +90，+1.8 BB，BB/100 +36，VPIP 60%，PFR 40%，单独胜率 20%。重复记录和重载后保持一致，锦标赛筹码不进入现金利润 |
| 恢复 | PASS | 两玩法四街逐项核对牌堆、索引、公共牌、庄家、当前注额、行动座位、行动历史和玩家数据。全下、边池和补码边界另由存档测试覆盖 |
| 视口 | PASS | Chromium 与 WebKit 使用 1440×900、1280×720、390×844、360×800、844×390。检查横向溢出、操作按钮高度、弹窗与键盘。主流程无控制台错误或 HTTP 失败记录。未穷举全部系统安全区 |

[手机竖屏](functional-evidence/2026-12-31/webkit-layout-390x844.png) · [手机横屏](functional-evidence/2026-12-31/chromium-layout-844x390.png)。所有浏览器用例使用独立上下文和本地测试存档，未读写用户的线上生涯。完整截图保存在本工作区的 `.audit-evidence/browser-acceptance/` 和 `.audit-evidence/browser-acceptance-extra/`。

## 离线与升级

- PASS，构建使用 `/local-poker-game-v1/`。验证中文清单、相对启动路径、standalone、白色主题、192 和 512 图标、favicon、SW 和预缓存。
- Chromium 的 Playwright 断网刷新 PASS。WebKit 同一 API 抛出内部错误，记为 NOT RUN。额外验证先确认 SW 控制页面，实际关闭测试源站，确认直连失败，再刷新、读取昵称和打开统计页。两引擎均 PASS。[停服脚本](functional-evidence/2026-12-31/offline-probe.mjs) · [记录](functional-evidence/2026-12-31/stopped-final.log)
- Chrome 独立配置跨构建更新 PASS。从 `index-DhpaqZuH.js` 到 `index-CCPGbPqj.js`，保留昵称、10,000 资金和静音设置。[更新结果](functional-evidence/2026-12-31/update-result.json)

## 依赖、冗余与后续建议

1. npm audit 从低 1、中 8、高 3、严重 4 降至 0，生产依赖前后均为 0。npm ls 核验 Vite 8.4.6、Vitest 4.1.12、jsdom 27.4.0。显式保留 vite-node 6.0.0 供既有脚本使用。仅对 workbox-build 指定 glob 15.0.20。未强制升级。npm ci 仍提示可选 fsevents 安装脚本审批，未扩大执行权限。建议上游兼容后移除 glob 覆盖。
2. 入口、脚本、测试和 setup 静态引用分析发现 `src/career/cashBuyIn.ts` 仅提供旧类型转发和返回空数组的辅助函数。保留以免影响外部引用。src、tests、scripts 未发现字节完全相同的文件。默认和专项测试会覆盖部分相同用例，发布 Smoke 独立。无须清理历史验收材料。
3. 优先给首次入桌和锦标赛结束增加跨存储写入中断测试。已有现金桌下一手的原子保存测试不覆盖全部异常关机时点。沙盒必胜模式由原分支提供，建议为其结果增加独立标记，避免与实战分析混用。未改动已有沙盒开关、可选桌布和正常发牌逻辑。
4. 后续按现金桌、锦标赛拆分 534 行的 App.tsx，优先分离存档和导航。实体机优先测系统手势区、安装后冷启动和系统音量切换。

## 限制与交付

- 最终 FAIL 为 0。WebKit 模拟断网指令、实体 iPhone Safari 与 Android Chrome、Windows Edge、系统级 PWA 安装、实体扬声器试听、逐页点击全部 500 页、全阶段强制断电均为 NOT RUN。离线停服复测独立报告。
- 14K 完整矩阵和十万手等大规模测试按要求 NOT RUN。项目无 lint 命令，lint 为 NOT RUN。Git diff 空白检查通过。
- 本次仅本地提交。Push、GitHub Actions、Pages 部署和线上验收均为 NOT RUN。未改动远端 main。

## 代码修改清单

- `package-lock.json`
- `package.json`
- `scripts/functionalBrowser.mjs`
- `src/App.tsx`
- `src/ai/preflopStrategy.ts`
- `src/career/careerService.ts`
- `src/components/ActionPanel/ActionPanel.tsx`
- `src/components/HandRankingGuide/HandRankingGuide.tsx`
- `src/game/betting.ts`
- `src/game/gameEngine.ts`
- `src/pages/Game/GamePage.tsx`
- `src/pages/TableSelect/TableSelectPage.tsx`
- `src/pages/TournamentSelect/TournamentSelectPage.tsx`
- `src/store/careerStore.ts`
- `tests/ai/preflopStrategy.test.ts`
- `tests/game/raiseRightsRegression.test.ts`
- `tests/ui/actionPanel.test.tsx`
- `tests/ui/cashBuyIn.test.tsx`
- `tests/ui/handRankingGuide.test.tsx`
- `vitest.config.ts`

本报告及同级 functional-evidence/2026-12-31 目录为独立验收材料。
