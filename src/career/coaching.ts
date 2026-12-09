import type { PlayerProfile } from './playerProfile';
import { profileBaseline } from './playerProfile';

export type CoachSeverity = 'HIGH' | 'MEDIUM' | 'LOW' | 'INFO';

export type CoachInsight = {
  id: string;
  severity: CoachSeverity;
  title: string;
  body: string;
  evidence: string[];
  drill: string;
  /** Total hands behind this report; individual metric samples are in evidence. */
  sampleHands: number;
  score: number;
};

export type CoachingReport = {
  summary: string;
  insights: CoachInsight[];
  focus: string[];
  sampleHands: number;
};

const SEVERITY_SCORE: Record<CoachSeverity, number> = { HIGH: 300, MEDIUM: 200, LOW: 100, INFO: 0 };

function pct(value: number | null): string {
  return value === null || !Number.isFinite(value) ? '—' : `${Math.round(value * 100)}%`;
}

function bb100(value: number): string {
  return `${value >= 0 ? '+' : ''}${value.toFixed(1)} BB/100`;
}

export function buildCoachingReport(profile: PlayerProfile): CoachingReport {
  const baseline = profileBaseline(profile.mode, profile.tableSize, profile.matchType, profile.tableLevel);
  const sample = profile.sampleHands;
  const insights: CoachInsight[] = [];
  const add = (insight: Omit<CoachInsight, 'score' | 'sampleHands'> & { score?: number }) => {
    insights.push({ ...insight, sampleHands: sample, score: insight.score ?? SEVERITY_SCORE[insight.severity] });
  };
  const metrics = profile.metrics;

  if (sample < 30) {
    return {
      summary: `当前${profile.labelZh === '样本不足' ? '样本不足' : `打法偏向${profile.labelZh}`}，仅记录 ${sample} 手。先完成至少 50 手，再让 AI 教练给出可靠的漏洞结论。`,
      insights: [{
        id: 'sample',
        severity: 'INFO',
        title: '样本还不够',
        body: '少于 30 手时，VPIP/PFR 的波动会非常大，先不要根据短期结果改变整体策略。',
        evidence: [`已记录 ${sample} 手`, '建议 50 手后再看风格，100 手后再看漏洞'],
        drill: '继续用当前策略打 50 手，并记录每手的位置。',
        sampleHands: sample,
        score: 0,
      }],
      focus: ['先积累 50 手样本'],
      sampleHands: sample,
    };
  }

  const vpip = metrics.vpip;
  const pfr = metrics.pfr;
  const pfrRatio = vpip !== null && pfr !== null && vpip > 0 ? pfr / vpip : null;
  if (vpip !== null) {
    const diff = vpip - baseline.vpip;
    if (diff >= 0.08) {
      add({
        id: 'vpip-loose', severity: sample >= 150 ? 'HIGH' : 'MEDIUM',
        title: '入池范围偏松',
        body: '翻前参与的手牌明显多于同级别基准，边缘牌在不利位置会放大翻后失误。',
        evidence: [`VPIP ${pct(vpip)}，基准约 ${pct(baseline.vpip)}`],
        drill: '前位只开约 15% 起手牌；同花连张和小对子优先在后位游戏。',
        score: 290 + Math.round(diff * 100),
      });
    } else if (diff <= -0.08) {
      add({
        id: 'vpip-tight', severity: sample >= 150 ? 'HIGH' : 'MEDIUM',
        title: '入池范围偏紧',
        body: '翻前放弃过多可玩牌，容易被对手持续偷盲，也浪费了后位优势。',
        evidence: [`VPIP ${pct(vpip)}，基准约 ${pct(baseline.vpip)}`],
        drill: '后位面对弃牌到你的局面，放宽到约 30% 开池；盲注位增加防守。',
        score: 280 + Math.round(-diff * 100),
      });
    }
  }

  if (pfrRatio !== null && pfrRatio < baseline.passivePfrRatio) {
    add({
      id: 'pfr-passive', severity: pfrRatio < 0.45 ? 'HIGH' : 'MEDIUM',
      title: '翻前过于被动',
      body: '入池后加注比例偏低，大量跟注让对手便宜看翻牌，也让你很难代表强牌。',
      evidence: [`PFR/VPIP = ${pfrRatio.toFixed(2)}`, `PFR ${pct(pfr)} / VPIP ${pct(vpip)}`],
      drill: '把“可玩但不够加注”的牌改成弃牌或加注，减少平跟。',
      score: 260,
    });
  }

  if (metrics.threeBet !== null && sample >= 100) {
    if (metrics.threeBet < 0.04) {
      add({
        id: 'threebet-low', severity: 'MEDIUM',
        title: '3-Bet 频率偏低',
        body: '几乎只用强牌 3-Bet，范围可预测；面对偷盲时也缺少反制。',
        evidence: [`3-Bet ${pct(metrics.threeBet)}`],
        drill: '在 BTN vs CO、SB vs BTN 增加少量诈唬 3-Bet，先固定 2–3 个组合。',
        score: 230,
      });
    } else if (metrics.threeBet > 0.16) {
      add({
        id: 'threebet-high', severity: 'MEDIUM',
        title: '3-Bet 频率偏高',
        body: '3-Bet 过多会让对手用强牌跟注或 4-Bet，你的边缘牌容易陷入大底池。',
        evidence: [`3-Bet ${pct(metrics.threeBet)}`],
        drill: '收紧前位 3-Bet 范围，把部分诈唬改成跟注或弃牌。',
        score: 225,
      });
    }
  }

  if (metrics.foldToThreeBet !== null && metrics.foldToThreeBet > 0.7 && sample >= 100) {
    add({
      id: 'fold-threebet', severity: 'MEDIUM',
      title: '面对 3-Bet 弃牌过多',
      body: '对手可以用任意两张牌 3-Bet 剥削你；你的开池范围需要保留更多继续游戏的组合。',
      evidence: [`Fold-to-3-Bet ${pct(metrics.foldToThreeBet)}`],
      drill: '选 2–3 个有阻断牌的组合（如 A5s、KQs）继续跟注或 4-Bet 诈唬。',
      score: 220,
    });
  }

  if (metrics.foldToPostflopBet !== null && metrics.foldToPostflopBet > 0.65) {
    add({
      id: 'overfold', severity: sample >= 150 ? 'HIGH' : 'MEDIUM',
      title: '翻后面对下注弃牌过多',
      body: '防守频率不足会让对手用空气持续下注获利，尤其是小尺度下注。',
      evidence: [`面对翻后下注弃牌 ${pct(metrics.foldToPostflopBet)}`],
      drill: '面对半池以内下注，至少用带后门听牌/高张的组合继续；先守住 MDF。',
      score: 270,
    });
  } else if (metrics.foldToPostflopBet !== null && metrics.foldToPostflopBet < 0.35) {
    add({
      id: 'underfold', severity: 'MEDIUM',
      title: '翻后跟注偏多',
      body: '面对大尺度下注仍然频繁跟注，容易被价值下注榨取；需要区分抓诈和纯空气。',
      evidence: [`面对翻后下注弃牌 ${pct(metrics.foldToPostflopBet)}`],
      drill: '河牌面对超池下注时，只用能击败价值范围的牌跟注。',
      score: 215,
    });
  }

  if (metrics.af !== null && metrics.af < baseline.passiveAf && sample >= 100) {
    add({
      id: 'af-low', severity: 'LOW',
      title: '翻后激进度偏低',
      body: '跟注多于下注/加注，强牌容易错过价值，弱牌也难以施加压力。',
      evidence: [`AF ${metrics.af.toFixed(2)}`, `基准约 ${baseline.passiveAf.toFixed(1)}+`],
      drill: '翻牌击中顶对以上时主动下注，不要总是过牌跟注。',
      score: 180,
    });
  }

  if (metrics.wtsd !== null && metrics.wtsd > 0.35 && sample >= 100) {
    add({
      id: 'wtsd-high', severity: 'MEDIUM',
      title: '摊牌率偏高',
      body: '过多边缘牌走到摊牌，说明翻后没有及时放弃被压制的牌。',
      evidence: [`WTSD ${pct(metrics.wtsd)}`],
      drill: '转牌/河牌面对持续压力时，重新评估踢脚和阻断牌，减少勉强跟到底。',
      score: 190,
    });
  }

  if (profile.positionLeaks.length > 0 && profile.positionLeaks[0].hands >= 30) {
    const leak = profile.positionLeaks[0];
    add({
      id: 'position-leak', severity: leak.bb100 < -25 ? 'MEDIUM' : 'LOW',
      title: `${leak.labelZh}长期亏损`,
      body: '该位置的入池范围和翻后处理需要单独练习，别用整体盈利掩盖位置漏洞。',
      evidence: [`${leak.labelZh} ${leak.hands} 手，${bb100(leak.bb100)}`],
      drill: `下一阶段重点练习${leak.labelZh}：先收紧开池，再记录每次摊牌。`,
      score: 200 + Math.min(60, Math.abs(leak.bb100)),
    });
  }

  if (profile.startingHandLeaks.length > 0 && profile.startingHandLeaks[0].hands >= 20) {
    const leak = profile.startingHandLeaks[0];
    add({
      id: 'starting-hand-leak', severity: leak.bb100 < -80 ? 'MEDIUM' : 'LOW',
      title: `${leak.startingHand} 长期亏损`,
      body: '这个起手牌类在当前样本里明显亏损，先检查是否在不利位置过度游戏。',
      evidence: [`${leak.startingHand} ${leak.hands} 手，${bb100(leak.bb100)}`],
      drill: `回看 ${leak.startingHand} 的亏损手牌，前位减少跟注，后位再考虑加注。`,
      score: 170 + Math.min(60, Math.abs(leak.bb100)),
    });
  }

  if (insights.length === 0) {
    add({
      id: 'balanced', severity: 'INFO',
      title: '整体结构比较均衡',
      body: '当前核心指标没有明显偏离基准，继续积累样本并关注位置与起手牌的细节。',
      evidence: [`样本 ${sample} 手`, `VPIP ${pct(vpip)} / PFR ${pct(pfr)}`],
      drill: '保持当前框架，每 100 手复查一次位置盈亏。',
      score: 0,
    });
  }

  insights.sort((left, right) => right.score - left.score);
  const top = insights.slice(0, 3);
  const focus = top.filter((insight) => insight.severity !== 'INFO').slice(0, 2).map((insight) => insight.drill);
  const summary = sample < 100
    ? `初步画像：${profile.labelZh}（${sample} 手，置信度 ${Math.round(profile.confidence * 100)}%）。先按优先级修复一个问题，样本到 100 手后再复查。`
    : `当前打法偏向${profile.labelZh}（${sample} 手，置信度 ${Math.round(profile.confidence * 100)}%）。AI 教练建议优先处理「${top[0]?.title ?? '继续积累样本'}」，再逐步修正次要漏洞。`;
  return { summary, insights: top, focus, sampleHands: sample };
}
