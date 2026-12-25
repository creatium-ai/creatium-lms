/** The frame's own colors, by name: a brand's come in over them. */
export const TEAL = 'var(--teal)';
export const ON_TEAL = 'var(--on-teal)';
export const GLASS_EDGE = '1px solid var(--glass-edge)';

/** What is filled with the main color. A theme whose words are light gives these a color of their own. */
export const FILL = 'var(--fill, var(--teal))';
export const ON_FILL = 'var(--on-fill, var(--on-teal))';

/** Some of the main color, as a line or a light ground. */
export const tealAt = (percent: number): string =>
  `color-mix(in srgb, var(--teal) ${percent}%, transparent)`;
export const GOLD = 'var(--gold-soft)';
export const ON_GOLD = 'var(--on-gold)';
