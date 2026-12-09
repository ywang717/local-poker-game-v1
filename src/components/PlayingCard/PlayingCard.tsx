import type { Card } from '../../game/cards';

const suitSymbol: Record<Card['suit'], string> = { spades: '♠', hearts: '♥', diamonds: '♦', clubs: '♣' };
const rankLabel: Record<number, string> = { 14: 'A', 13: 'K', 12: 'Q', 11: 'J', 10: '10' };

export function PlayingCard({ card, hidden = false, highlighted = false }: { card?: Card; hidden?: boolean; highlighted?: boolean }) {
  if (hidden || !card) return <span className="playing-card playing-card--hidden">?</span>;
  const red = card.suit === 'hearts' || card.suit === 'diamonds';
  const classes = ['playing-card', red ? 'playing-card--red' : '', highlighted ? 'playing-card--winning' : ''].filter(Boolean).join(' ');
  return <span className={classes} aria-label={`${rankLabel[card.rank] ?? card.rank}${suitSymbol[card.suit]}`}>
    <span className="playing-card__rank">{rankLabel[card.rank] ?? card.rank}</span><span className="playing-card__suit">{suitSymbol[card.suit]}</span>
  </span>;
}
