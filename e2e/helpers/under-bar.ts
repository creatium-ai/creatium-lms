/** Where a box starts and ends down the window, as `getBoundingClientRect` gives it. */
export interface Edges {
  top: number;
  bottom: number;
}

/** The same, and across the window. */
export interface Box extends Edges {
  left: number;
  right: number;
}

const crossedAt = (control: Edges, edge: number): boolean =>
  control.top < edge && control.bottom > edge;

/**
 * True when an edge of the bar runs through the control: its bottom edge (part of the control
 * shows below the bar) or its top edge, which is the top of the window (part is scrolled out).
 * A control wholly under the bar, wholly below it or wholly out of the window is not cut by it.
 * `bar` is null on a page with no bar stuck to the top.
 */
export const cutByBar = (control: Edges, bar: Edges | null): boolean =>
  bar !== null && (crossedAt(control, bar.bottom) || crossedAt(control, bar.top));

/**
 * True when the page has scrolled the whole control behind the bar. A control of the bar itself
 * is in plain view, so it is never behind it, and neither is one beside a bar that is a column.
 */
export const isBehindBar = (control: Box & { isOnBar: boolean }, bar: Box): boolean =>
  !control.isOnBar &&
  control.top >= bar.top &&
  control.bottom <= bar.bottom &&
  control.left >= bar.left &&
  control.right <= bar.right;
