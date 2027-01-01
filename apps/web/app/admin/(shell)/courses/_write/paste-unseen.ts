/**
 * What nobody reads on a pasted page, or what would do something there. The editor knows none of
 * it, and would keep only its words: the lines of a script, or the choices of a form.
 */
const NOT_WORDS = [
  ...['script', 'style', 'link', 'meta', 'base', 'title', 'noscript', 'template'],
  ...['iframe', 'frame', 'object', 'embed', 'applet', 'svg', 'canvas', 'audio', 'video', 'map'],
  ...['input', 'select', 'textarea', 'button', 'datalist', 'progress', 'meter', '[hidden]'],
].join(', ');

const HIDDEN_IN_WORD = /mso-hide\s*:\s*all/i;

/** A mail can hold words for a filter, or for the list of mails, that are not in the mail. */
const isHidden = (part: HTMLElement): boolean =>
  part.style.display === 'none' ||
  part.style.visibility === 'hidden' ||
  /^0(?:px|pt|em|%)?$/.test(part.style.fontSize) ||
  HIDDEN_IN_WORD.test(part.getAttribute('style') ?? '');

/** A list with boxes to tick, as a page writes it, is the check list of ours. */
function checkLists(body: HTMLElement): void {
  for (const list of body.querySelectorAll<HTMLElement>('ul')) {
    const items = [...list.children] as HTMLElement[];
    const boxes = items.map((item) =>
      item.querySelector<HTMLInputElement>(
        ':scope > input[type="checkbox"], :scope > label > input[type="checkbox"], :scope > p > input[type="checkbox"]',
      ),
    );
    if (items.length === 0 || boxes.includes(null)) {
      continue;
    }
    list.dataset['type'] = 'taskList';
    items.forEach((item, at) => {
      item.dataset['type'] = 'taskItem';
      item.dataset['checked'] = String(boxes[at]?.hasAttribute('checked') === true);
    });
  }
}

export function dropUnseen(body: HTMLElement): void {
  checkLists(body);
  body.querySelectorAll(NOT_WORDS).forEach((part) => part.remove());
  for (const part of body.querySelectorAll<HTMLElement>('[style]')) {
    if (isHidden(part)) {
      part.remove();
    }
  }
}
