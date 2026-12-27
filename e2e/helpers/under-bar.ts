/** Where a box starts and ends down the window, as `getBoundingClientRect` gives it. */
export interface Edges {
  top: number;
  bottom: number;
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

/** True when all of the control's height lies within the bar's: whatever shows is beside the bar. */
export const isBehindBar = (control: Edges, bar: Edges): boolean =>
  control.top >= bar.top && control.bottom <= bar.bottom;

/**
 * Runs in the page. True when a scroll to the middle of the window brings the whole control out,
 * large enough to press and with nothing over it. The page is left where it stood, and so is every
 * box around the control that scrolls by itself, such as a wide table.
 */
export function isFreeOnceScrolled(control: Element, smallest: number): boolean {
  const INSIDE = 2;
  const { scrollX, scrollY } = window;
  const stood: [Element, number, number][] = [];
  for (let box = control.parentElement; box !== null; box = box.parentElement) {
    stood.push([box, box.scrollLeft, box.scrollTop]);
  }
  control.scrollIntoView({ block: 'center', behavior: 'instant' });
  const { left, right, top, bottom, width, height } = control.getBoundingClientRect();
  const across = (left + right) / 2;
  const down = (top + bottom) / 2;
  const points: [number, number][] = [
    [across, down],
    [left + INSIDE, down],
    [right - INSIDE, down],
    [across, top + INSIDE],
    [across, bottom - INSIDE],
  ];
  const isInFront = points.every(([x, y]) => control.contains(document.elementFromPoint(x, y)));
  for (const [box, left, top] of stood) {
    box.scrollTo({ left, top, behavior: 'instant' });
  }
  window.scrollTo({ left: scrollX, top: scrollY, behavior: 'instant' });
  return isInFront && width >= smallest && height >= smallest;
}
