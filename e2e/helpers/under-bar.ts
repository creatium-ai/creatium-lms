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

/**
 * Runs in the page. True when the scrim of an open dialog lies over the control, so no press gets
 * to it. What the dialog holds and what lies over it, such as a menu, is in front of the scrim. A
 * control that shows at no point, such as one scrolled out of a menu, is not known to be covered.
 */
export function isUnderScrim(control: Element): boolean {
  const INSIDE = 1;
  const { left, right, top, bottom } = control.getBoundingClientRect();
  const [west, east] = [Math.max(left, 0), Math.min(right, window.innerWidth)];
  const [north, south] = [Math.max(top, 0), Math.min(bottom, window.innerHeight)];
  const across = [west + INSIDE, (west + east) / 2, east - INSIDE];
  const down = [north + INSIDE, (north + south) / 2, south - INSIDE];
  const covered = across.flatMap((x) =>
    down.flatMap((y) => {
      const frontToBack = document.elementsFromPoint(x, y);
      const own = frontToBack.findIndex((part) => control.contains(part));
      const scrim = frontToBack.findIndex((part) => part.matches('[data-overlay-scrim]'));
      return own === -1 ? [] : [scrim !== -1 && scrim < own];
    }),
  );
  return covered.length > 0 && covered.every(Boolean);
}
