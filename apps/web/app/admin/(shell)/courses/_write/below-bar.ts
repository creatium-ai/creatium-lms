/** Where what stands beside the page starts, under the title and the tools. */
const TOP = 152;
const GAP = 8;
const NAME = '--below-bar';

/** For `top` of a panel that sticks beside the page. */
export const belowBarTop = `var(${NAME}, ${TOP}px)`;

/** Keeps its first line in sight when the bar gets taller, as with "Find and replace" in it. */
export function keepBelowBar(panel: HTMLElement | null): (() => void) | undefined {
  const bar = panel?.closest('[role="dialog"]')?.querySelector('header');
  if (!panel || !bar || typeof ResizeObserver === 'undefined') {
    return undefined;
  }
  const watch = new ResizeObserver(() => {
    panel.style.setProperty(NAME, `${Math.max(TOP, bar.offsetHeight + GAP)}px`);
  });
  watch.observe(bar);
  return () => watch.disconnect();
}
