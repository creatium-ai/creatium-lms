/** Between the list and the name, and at least this much to the edge of the window. */
const GAP = 8;
const EDGE = 16;
const TALLEST = 300;
/** Below this not even one course and the heading show: the page is then scrolled instead. */
const LEAST = 120;

export interface Around {
  /** The name of the course, which the list opens from. */
  top: number;
  bottom: number;
  /** Where the page starts, below the menu. */
  ceiling: number;
  /** The height of the window. */
  height: number;
  /** How tall the list is with all of its courses. */
  wanted: number;
}

/** Below the name while all of the list fits there, or else where there is more room. */
export function roomFor({ top, bottom, ceiling, height, wanted }: Around): {
  isAbove: boolean;
  room: number;
} {
  const below = height - bottom - GAP - EDGE;
  const above = top - GAP - Math.max(ceiling, EDGE);
  const isAbove = below < Math.min(wanted, TALLEST) && above > below;
  const room = Math.max(LEAST, Math.min(TALLEST, isAbove ? above : below));
  return { isAbove, room: Math.floor(room) };
}

/** Keeps the list inside the window. On a phone it is a sheet with a place of its own. */
export function placeList(list: HTMLElement): void {
  const name = list.offsetParent;
  if (name === null) {
    return;
  }
  const { top, bottom } = name.getBoundingClientRect();
  const ceiling = list.closest('main')?.getBoundingClientRect().top ?? 0;
  const around = { top, bottom, ceiling, height: window.innerHeight, wanted: list.scrollHeight };
  const { isAbove, room } = roomFor(around);
  list.dataset.above = String(isAbove);
  list.style.setProperty('--room', `${room}px`);
}
