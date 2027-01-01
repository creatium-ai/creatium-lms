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
/** What a part says of itself. Anything else goes by the part around it. */
const SHOWN: Readonly<Record<string, boolean>> = {
  ...{ visible: true, initial: true },
  ...{ hidden: false, collapse: false },
};
const isUnsaid = (look: string): boolean => look === '' || look === 'inherit';
/** A size that goes by the one around it. */
const BY_AROUND = /(?:[^r]em|%)$/;

function unseenAt(part: HTMLElement, around: Unseen): Unseen {
  const { fontSize, visibility } = part.style;
  // An old mail says it on the part: `<font size="2">`.
  const hasOwn = isUnsaid(fontSize) && part.matches('font[size]');
  const isSame = !hasOwn && (isUnsaid(fontSize) || BY_AROUND.test(fontSize));
  const isShown = SHOWN[visibility];
  return {
    isTiny: Number.parseFloat(fontSize) === 0 || (isSame && around.isTiny),
    isHidden: isShown === undefined ? around.isHidden : !isShown,
  };
}

/** Empty cells keep the others in their columns. A picture, a line or a new line has no letters. */
const CELLS = 'td, th';
const NO_LETTERS = 'img, hr, br';
const staysEmpty = (part: HTMLElement, { isHidden }: Unseen): boolean =>
  part.matches(CELLS) || (!isHidden && part.matches(NO_LETTERS));

/** How each part of a page is seen, from the outside in. */
function looksOf(body: HTMLElement): Map<Node, Unseen> {
  const looks = new Map<Node, Unseen>([[body, unseenAt(body, SEEN)]]);
  const walker = body.ownerDocument.createTreeWalker(body);
  while (walker.nextNode()) {
    const { currentNode: node } = walker;
    const around = (node.parentNode && looks.get(node.parentNode)) ?? SEEN;
    looks.set(node, node instanceof HTMLElement ? unseenAt(node, around) : around);
  }
  return looks;
}

/**
 * A mail can hold words for a filter, or for the list of mails, that are not in the mail. It also
 * sets a size of nothing around its columns, and gives the words inside a size of their own.
 */
function dropUnseenWords(body: HTMLElement): void {
  const unseen = [...looksOf(body)].filter(([, look]) => look.isTiny || look.isHidden);
  // From the inside out: a part is empty once all that was in it is gone.
  for (const [node, look] of unseen.reverse()) {
    if (node instanceof Text) {
      node.remove();
    } else if (node instanceof HTMLElement && node !== body) {
      if (node.childNodes.length === 0 && !staysEmpty(node, look)) {
        node.remove();
      }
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
