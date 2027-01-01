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

/** A part that is not there takes everything in it along. */
const isGone = (part: HTMLElement): boolean =>
  part.style.display === 'none' || HIDDEN_IN_WORD.test(part.getAttribute('style') ?? '');

/** Why the words of a part are not seen. What is in it can say otherwise for itself. */
interface Unseen {
  isTiny: boolean;
  isHidden: boolean;
}

const SEEN: Unseen = { isTiny: false, isHidden: false };
const isUnsaid = (look: string): boolean => look === '' || look === 'inherit';
/** A size that goes by the one around it. */
const BY_AROUND = /(?:[^r]em|%)$/;

function unseenAt({ style }: HTMLElement, around: Unseen): Unseen {
  const { fontSize, visibility } = style;
  const isSame = isUnsaid(fontSize) || BY_AROUND.test(fontSize);
  return {
    isTiny: Number.parseFloat(fontSize) === 0 || (isSame && around.isTiny),
    isHidden: isUnsaid(visibility) ? around.isHidden : visibility !== 'visible',
  };
}

/** Empty cells keep the others in their columns, and a picture or a line has no letters. */
const CELLS = 'td, th';
const NO_LETTERS = 'img, hr';
const staysEmpty = (part: HTMLElement, { isHidden }: Unseen): boolean =>
  part.matches(CELLS) || (!isHidden && part.matches(NO_LETTERS));

/**
 * A mail can hold words for a filter, or for the list of mails, that are not in the mail. It also
 * sets a size of nothing around its columns, and gives the words inside a size of their own.
 */
function dropUnseenWords(body: HTMLElement): void {
  const looks = new Map<Node | null, Unseen>([[body, unseenAt(body, SEEN)]]);
  const unseen: HTMLElement[] = [];
  const walker = body.ownerDocument.createTreeWalker(body);
  const words: Node[] = [];
  while (walker.nextNode()) {
    const node = walker.currentNode;
    const around = looks.get(node.parentNode) ?? SEEN;
    const look = node instanceof HTMLElement ? unseenAt(node, around) : around;
    looks.set(node, look);
    if (look.isTiny || look.isHidden) {
      (node instanceof HTMLElement ? unseen : words).push(node as HTMLElement);
    }
  }
  words
    .filter((node) => node.nodeType === Node.TEXT_NODE)
    .forEach((node) => node.parentNode?.removeChild(node));
  // From the inside out: a part is empty once all that was in it is gone.
  for (const part of unseen.reverse()) {
    if (part.childNodes.length === 0 && !staysEmpty(part, looks.get(part) ?? SEEN)) {
      part.remove();
    }
  }
}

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
    if (isGone(part)) {
      part.remove();
    }
  }
  dropUnseenWords(body);
}
