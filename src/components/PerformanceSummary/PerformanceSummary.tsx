import type { CareerState } from '../../career/careerState';

const money = (value: number) => `${value >= 0 ? '+' : ''}${value.toLocaleString('zh-CN')}`;

export function PerformanceSummary({ career }: { career: CareerState }) {
  const cashHands = career.handHistory.filter((hand) => (hand.matchType ?? 'CASH') === 'CASH').slice(0, 200).reverse();
  const recent = cashHands.slice(-20);
  const recentNet = recent.reduce((sum, hand) => sum + hand.playerNet, 0);
  const recentWins = recent.filter((hand) => hand.playerNet > 0).length;
  let running = 0;
  const points = cashHands.map((hand) => { running += hand.playerNet; return running; });
  if (cashHands.length < 2) {
    return <section className="performance-summary" aria-label="近期表现"><p className="eyebrow">近期表现</p><p className="empty-state">再完成几手现金桌后显示盈利曲线。</p></section>;
  }
  const min = Math.min(...points, 0);
  const max = Math.max(...points, 0);
  const span = Math.max(1, max - min);
  const path = points.map((value, index) => `${index === 0 ? 'M' : 'L'} ${(index / (points.length - 1) * 300).toFixed(1)} ${(76 - (value - min) / span * 64).toFixed(1)}`).join(' ');
  const positive = points.at(-1)! >= 0;
  return <section className="performance-summary" aria-label="近期表现">
    <div className="performance-summary__heading"><div><p className="eyebrow">近期表现</p><strong className={positive ? 'profit' : 'loss'}>{money(running)}</strong></div><span>最近 {cashHands.length} 手现金桌</span></div>
    <svg className="performance-curve" viewBox="0 0 300 80" role="img" aria-label={`最近 ${cashHands.length} 手累计盈利曲线，当前 ${money(running)}`} preserveAspectRatio="none"><path d={path} fill="none" stroke={positive ? '#2F9E6B' : '#C62E45'} strokeWidth="2" vectorEffect="non-scaling-stroke" /></svg>
    <div className="performance-summary__recent"><span>最近 {recent.length} 手</span><strong className={recentNet >= 0 ? 'profit' : 'loss'}>{money(recentNet)}</strong><span>胜率 {recent.length ? Math.round(recentWins / recent.length * 100) : 0}%</span></div>
  </section>;
}
