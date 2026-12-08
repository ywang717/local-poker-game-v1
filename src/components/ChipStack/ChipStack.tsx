/** Decorative pure-CSS chip pile used by the pot display. */
export function ChipStack({ amount, size = 'default' }: { amount: number; size?: 'small' | 'default' }) {
  const chipCount = amount <= 0 ? 0 : amount < 100 ? 2 : amount < 1_000 ? 3 : 4;
  return <span className={`chip-stack chip-stack--${size}`} aria-hidden="true">
    {Array.from({ length: chipCount }, (_, index) => <span className="chip-stack__chip" key={index} />)}
  </span>;
}
