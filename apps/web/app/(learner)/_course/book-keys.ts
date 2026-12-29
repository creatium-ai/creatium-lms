const BUSY = [
  'input',
  'textarea',
  'select',
  '[contenteditable]',
  'video',
  'audio',
  'iframe',
  'object',
  'embed',
  'dialog',
  '[role="dialog"]',
  '[role="alertdialog"]',
  '[role="menu"]',
  '[role="menubar"]',
  '[role="menuitem"]',
  '[role="slider"]',
  '[role="listbox"]',
  '[role="textbox"]',
  '[role="tablist"]',
  '[role="combobox"]',
  '[role="toolbar"]',
  '[role="radiogroup"]',
  '[role="grid"]',
].join(',');

function usesArrows(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) {
    return false;
  }
  if (target.closest(BUSY)) {
    return true;
  }
  for (let node: Element | null = target; node; node = node.parentElement) {
    if (
      node.scrollWidth > node.clientWidth &&
      /^(auto|scroll|overlay)$/.test(getComputedStyle(node).overflowX)
    ) {
      return true;
    }
  }
  return false;
}
function modified(event: KeyboardEvent) {
  return (
    event.defaultPrevented ||
    event.isComposing ||
    event.altKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.metaKey
  );
}
export function turnBy(event: KeyboardEvent): number {
  const step = Number(event.key === 'ArrowRight') - Number(event.key === 'ArrowLeft');
  if (!step || modified(event) || usesArrows(event.target) || usesArrows(document.activeElement)) {
    return 0;
  }
  return step;
}
