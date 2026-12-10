import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../../src/styles/theme.css', import.meta.url), 'utf8');

/** Slice the media block that contains a marker, without tripping on nested braces. */
function mediaBlockContaining(marker: string, media: string): string {
  const markerIndex = css.lastIndexOf(marker);
  if (markerIndex < 0) return '';
  const start = css.lastIndexOf(media, markerIndex);
  if (start < 0) return '';
  const candidates = [css.indexOf('\n@media', start + 1), css.indexOf('\n@keyframes', start + 1)]
    .filter((index) => index > start);
  return css.slice(start, Math.min(...candidates));
}

const phoneRules = mediaBlockContaining('.player-seat--human { grid-column: 1 / -1', '@media (max-width: 767px)');
const landscapeRules = mediaBlockContaining('.seat-grid { position: static; display: grid; grid-template-columns: repeat(3', '@media (orientation: landscape) and (max-height: 600px)');
const reducedMotionIndex = css.lastIndexOf('@media (prefers-reduced-motion: reduce)');

describe('responsive layout contract', () => {
  it('allows the document to shrink below the desktop layout width', () => {
    expect(css).not.toContain('body { margin: 0; min-width: 1280px;');
    expect(css).toContain('overflow-x: hidden');
  });

  it('defines touch-safe phone and landscape layouts', () => {
    expect(css).toContain('@media (max-width: 767px)');
    expect(css).toContain('@media (orientation: landscape) and (max-height: 600px)');
    expect(css).toContain('min-height: 44px');
    expect(css).toContain('env(safe-area-inset-bottom)');
  });

  it('lets the active phone page grow with the felt while keeping the controls fixed', () => {
    expect(css).toMatch(/\.game-page--active\s*\{[^}]*height:\s*auto/);
    expect(css).toMatch(/\.game-page--active\s*\{[^}]*overflow:\s*visible/);
    expect(css).toMatch(/\.game-page--active > \.action-panel\s*\{[^}]*position:\s*fixed/);
    expect(css).toMatch(/\.game-page--active\s*\{[^}]*padding-bottom:\s*calc\(200px/);
  });

  it('reveals every live player\'s hole cards at a phone showdown', () => {
    const showdownRules = css.slice(css.indexOf('.poker-table[data-street="SHOWDOWN"] .player-seat'));
    expect(showdownRules).toContain('.poker-table[data-street="SETTLEMENT"] .player-seat .hole-cards');
    expect(showdownRules).toContain('display: flex');
  });

  it('compacts the phone action bar without losing the primary controls', () => {
    expect(css).toMatch(/\.game-page \.action-panel\s*\{[^}]*padding:\s*6px 10px/);
    expect(css).toMatch(/\.game-page \.quick-bets\s*\{\s*display:\s*flex/);
  });

  it('keeps the portrait phone action bar to one row of 44px controls with a 16px input', () => {
    expect(css).toMatch(/@media \(max-width: 767px\) and \(orientation: portrait\) \{[\s\S]*?\.game-page--active \.action-panel > \.button\s*\{[^}]*flex:\s*1 1 0/);
    expect(css).toMatch(/\.game-page--active \.raise-control input\[type="number"\]\s*\{[^}]*font-size:\s*16px/);
    expect(css).toMatch(/\.game-page--active \.quick-bet\s*\{[^}]*min-height:\s*44px/);
    expect(css).toMatch(/\.game-page--active \.raise-amount\s*\{\s*display:\s*none/);
  });

  it('compacts short portrait iPhones so the fixed bar clears the local seat', () => {
    expect(css).toContain('@media (max-width: 767px) and (max-height: 520px) and (orientation: portrait)');
    expect(css).toMatch(/\.player-seat--human\s*\{\s*min-height:\s*84px/);
  });

  it('keeps the header, felt and fixed bar inside iPhone safe areas', () => {
    expect(css).toContain('env(safe-area-inset-left)');
    expect(css).toContain('env(safe-area-inset-right)');
    expect(css).toContain('env(safe-area-inset-top)');
    expect(css).toContain('max(12px, env(safe-area-inset-right))');
    expect(css).toContain('-webkit-text-size-adjust: 100%');
  });

  it('keeps quick bet controls large enough to tap', () => {
    expect(css).toMatch(/\.quick-bet\s*\{[^}]*min-height:\s*44px/);
    expect(css).not.toContain('.quick-bet { min-height: 36px');
  });

  it('gives the phone a two-column opponent grid with a full-width human seat', () => {
    expect(phoneRules).toMatch(/\.seat-grid\s*\{[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/);
    expect(phoneRules).toMatch(/\.player-seat--human\s*\{[^}]*grid-column:\s*1\s*\/\s*-1/);
  });

  it('puts the board above the seats on phones and keeps the action bar sticky', () => {
    expect(phoneRules).toMatch(/\.table-center\s*\{[^}]*order:\s*-1/);
    expect(phoneRules).toMatch(/\.action-panel\s*\{[^}]*position:\s*sticky/);
    expect(phoneRules).toContain('env(safe-area-inset-bottom)');
  });

  it('uses three compact seat columns and a top board in short landscape', () => {
    expect(landscapeRules).toMatch(/\.seat-grid\s*\{[^}]*grid-template-columns:\s*repeat\(3/);
    expect(landscapeRules).toMatch(/\.table-center\s*\{[^}]*order:\s*-1/);
  });

  it('pins a compact landscape action bar without trapping the felt in a short scroll box', () => {
    expect(css).toMatch(/\.game-page--active > \.action-panel\s*\{[^}]*position:\s*fixed/);
    expect(css).toMatch(/\.game-page--active > \.poker-table\s*\{[^}]*overflow:\s*visible/);
    expect(css).toMatch(/\.game-page--active \.raise-slider\s*\{\s*display:\s*none/);
  });

  it('keeps folded seats and the slider on desktop, but hides them on phones', () => {
    expect(css).toMatch(/@media \(max-width: 767px\) \{[\s\S]*?\.player-seat--folded\s*\{\s*display:\s*none/);
    expect(css).toMatch(/\.game-page \.raise-slider\s*\{\s*display:\s*none/);
  });

  it('uses inline action text instead of floating pills on desktop seats', () => {
    expect(css).toMatch(/\.player-seat > \.action-badge \{ display: none; \}/);
    expect(css).toContain('.seat-action-text');
  });

  it('always shows the inline action amount beside the stack', () => {
    expect(css).toMatch(/\.seat-meta\s*\{[^}]*display:\s*flex/);
    expect(css).not.toContain('.seat-action-text__amount { display: none; }');
  });

  it('hides stale action badges over the pot and side-pot area', () => {
    expect(css).toContain('.poker-table[data-street="SETTLEMENT"] .player-seat > .action-badge { display: none; }');
    expect(css).toContain('.poker-table[data-side-pots="true"] .player-seat > .action-badge { display: none; }');
  });

  it('scales board cards and the action bar up on desktop', () => {
    expect(css).toMatch(/@media \(min-width: 1400px\) \{[\s\S]*?\.poker-table \.community-cards \.playing-card\s*\{[^}]*width:\s*64px/);
    expect(css).toMatch(/@media \(min-width: 1400px\) \{[\s\S]*?\.action-panel\s*\{[^}]*min-height:\s*116px/);
    expect(css).toMatch(/\.community-cards \.playing-card:not\(\.playing-card--hidden\)\s*\{[^}]*animation:\s*community-card-flip/);
    expect(css).toContain('@keyframes community-card-flip');
  });

  it('sizes the desktop felt at 620px with roughly 160px seats', () => {
    expect(css).toMatch(/@media \(min-width: 1100px\) \{[\s\S]*?\.poker-table\s*\{[^}]*min-height:\s*620px/);
    expect(css).toMatch(/@media \(min-width: 1100px\) \{[\s\S]*?\.player-seat\s*\{[^}]*width:\s*160px/);
    expect(css).toMatch(/@media \(min-width: 900px\) and \(max-width: 1099px\)/);
  });
});

describe('game table visual system', () => {
  it('defines felt, seat, gold and blue design tokens', () => {
    for (const token of ['--felt-deep', '--felt-mid', '--seat-surface', '--color-gold', '--color-blue', '--motion-deal', '--motion-flip', '--motion-glow']) {
      expect(css).toContain(`${token}:`);
    }
    expect(css).toMatch(/\.poker-table\s*\{[^}]*radial-gradient/);
    expect(css).toMatch(/\.poker-table\s*\{[^}]*border:\s*8px solid var\(--felt-shell\)/);
  });

  it('uses tabular numbers for the table and controls', () => {
    expect(css).toContain('font-variant-numeric: tabular-nums');
  });

  it('honours the animation speed setting and reduced motion', () => {
    expect(css).toContain('.game-page[data-motion="INSTANT"]');
    expect(reducedMotionIndex).toBeGreaterThan(css.indexOf('@media (max-width: 767px)'));
    const reducedRules = css.slice(reducedMotionIndex);
    expect(reducedRules).toContain('animation: none !important');
  });

  it('unifies visible keyboard focus and button feedback', () => {
    expect(css).toMatch(/:focus-visible\s*\{[^}]*outline:\s*2px solid/);
    expect(css).toMatch(/\.button:hover:not\(:disabled\)\s*\{[^}]*transform:\s*translateY\(-1px\)/);
    expect(css).toMatch(/\.button:active:not\(:disabled\)\s*\{[^}]*transform:\s*translateY\(0\)/);
  });
});
