import { useMemo } from 'react';
import type { CareerState } from '../../career/careerState';
import type { GameMode } from '../../game/rules';
import type { MatchType } from '../../match/matchTypes';
import { buildPlayerProfile, type PlayerProfile } from '../../career/playerProfile';
import { buildCoachingReport, type CoachSeverity } from '../../career/coaching';

const percent = (value: number | null): string => value === null || !Number.isFinite(value) ? '—' : `${Math.round(value * 100)}%`;
const af = (value: number | null): string => value === null || !Number.isFinite(value) ? '—' : value.toFixed(2);
const confidence = (profile: PlayerProfile): string => profile.style === 'UNKNOWN' ? '样本不足' : `置信度 ${Math.round(profile.confidence * 100)}%`;
const styleClass = (profile: PlayerProfile): string => `style-badge style-badge--${profile.style.toLowerCase().replaceAll('_', '-')}`;
const severityLabel: Record<CoachSeverity, string> = { HIGH: '优先', MEDIUM: '建议', LOW: '留意', INFO: '提示' };

function Metrics({ profile }: { profile: PlayerProfile }) {
  return <dl className="coach-metrics">
    <div><dt>VPIP</dt><dd>{percent(profile.metrics.vpip)}</dd></div>
    <div><dt>PFR</dt><dd>{percent(profile.metrics.pfr)}</dd></div>
    <div><dt>AF</dt><dd>{af(profile.metrics.af)}</dd></div>
    <div><dt>3-Bet</dt><dd>{percent(profile.metrics.threeBet)}</dd></div>
    <div><dt>Fold to 3-Bet</dt><dd>{percent(profile.metrics.foldToThreeBet)}</dd></div>
    <div><dt>WTSD</dt><dd>{percent(profile.metrics.wtsd)}</dd></div>
  </dl>;
}

export function PlayerStyleCard({ career, matchType = 'CASH', mode = career.defaultMode, onOpenCoach }: {
  career: CareerState;
  matchType?: MatchType;
  mode?: GameMode;
  onOpenCoach?: () => void;
}) {
  const { profile, report } = useMemo(() => {
    const nextProfile = buildPlayerProfile(career, matchType, mode);
    return { profile: nextProfile, report: buildCoachingReport(nextProfile) };
  }, [career, matchType, mode]);
  return <section className="player-style-card" aria-label="AI 打法画像" data-testid="player-style-card">
    <div className="player-style-card__heading">
      <div><p className="eyebrow">AI 打法画像</p><h3><span className={styleClass(profile)}>{profile.labelZh}</span><small>{profile.labelEn}</small></h3></div>
      <span className="player-style-card__sample">{profile.sampleHands.toLocaleString('zh-CN')} 手 · {confidence(profile)}</span>
    </div>
    <p className="player-style-card__summary">{report.summary}</p>
    <Metrics profile={profile} />
    {onOpenCoach && <button type="button" className="button button--secondary player-style-card__link" onClick={onOpenCoach}>查看 AI 教练建议</button>}
  </section>;
}

export function PlayerCoachPanel({ career, matchType, mode }: { career: CareerState; matchType: MatchType; mode: GameMode }) {
  const { profile, report } = useMemo(() => {
    const nextProfile = buildPlayerProfile(career, matchType, mode);
    return { profile: nextProfile, report: buildCoachingReport(nextProfile) };
  }, [career, matchType, mode]);
  return <section className="player-coach" aria-labelledby="player-coach-title" data-testid="player-coach-panel">
    <div className="player-coach__heading">
      <div><p className="eyebrow">AI 教练</p><h3 id="player-coach-title"><span className={styleClass(profile)}>{profile.labelZh}</span><small>{profile.labelEn}</small></h3></div>
      <span className="player-style-card__sample">{profile.sampleHands.toLocaleString('zh-CN')} 手 · {confidence(profile)}</span>
    </div>
    <p className="player-coach__summary">{report.summary}</p>
    <Metrics profile={profile} />
    {report.focus.length > 0 && <div className="coach-focus"><strong>本周练习</strong><ul>{report.focus.map((item) => <li key={item}>{item}</li>)}</ul></div>}
    <div className="coach-insights" aria-label="AI 教练建议">
      {report.insights.map((insight) => <article className={`coach-insight coach-insight--${insight.severity.toLowerCase()}`} key={insight.id}>
        <div className="coach-insight__title"><span className="coach-severity">{severityLabel[insight.severity]}</span><strong>{insight.title}</strong></div>
        <span className="coach-sample">样本 {insight.sampleHands.toLocaleString('zh-CN')} 手</span>
        <p>{insight.body}</p>
        <ul className="coach-evidence">{insight.evidence.map((line) => <li key={line}>{line}</li>)}</ul>
        <p className="coach-drill"><strong>练习：</strong>{insight.drill}</p>
      </article>)}
    </div>
    <p className="coach-note">基于你本地记录的 {profile.sampleHands.toLocaleString('zh-CN')} 手统计生成；AF 与翻后弃牌率来自最近完整手牌记录。样本不足时会降低结论强度。完全离线，不上传手牌。</p>
  </section>;
}
