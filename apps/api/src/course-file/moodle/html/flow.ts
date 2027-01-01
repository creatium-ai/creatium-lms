import {
  ContentUrl,
  cutText,
  MAX_EMBED_TITLE_LENGTH,
  MAX_LIST_DEPTH,
  MAX_PICTURE_TEXT_LENGTH,
  type PageBlock,
  type PageListItem,
  type PageMark,
  PageVideoUrl,
} from '@open-lms/contracts';
import { attributeOf, type Element, type Node } from '../../../website-brand/elements.js';
import { asTyped, forBox, forItem, paragraph, Words } from './lines.js';
import { tableIn } from './table.js';
import { BOXES, HEADINGS, LOST, MARKS, UNSEEN } from './tags.js';

/** What a page needs to know of the backup it is in. */
export interface Around {
  /** The name the picture at this address has in the course file. */
  pictureAt: (address: string) => string | undefined;
  /** Something was there that no page here can show. */
  onLost: () => void;
}

const cleaned = (text: string): string =>
  text
    .replace(/[\0\p{Cs}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();

/** Reads HTML as the blocks of a page. Only what is known is taken, and none of it is HTML. */
export class Flow {
  private static readonly BLOCKS: ReadonlyMap<
    string,
    (flow: Flow, element: Element) => PageBlock[]
  > = new Map([
    ['ul', (flow, element) => flow.list(element)],
    ['ol', (flow, element) => flow.list(element)],
    ['blockquote', (flow, element) => flow.quote(element)],
    ['table', (flow, element) => tableIn(element, (nodes) => flow.inside(nodes))],
    ['pre', (_flow, element) => asTyped(element)],
    ['hr', () => [{ type: 'horizontalRule' }]],
    ['img', (flow, element) => flow.picture(element)],
    ['iframe', (flow, element) => flow.frame(element)],
    ['video', (flow, element) => flow.video(element)],
  ]);

  private readonly blocks: PageBlock[] = [];
  private readonly words = new Words();

  constructor(
    private readonly around: Around,
    private readonly listDepth = 0,
  ) {}

  read(nodes: readonly Node[], marks: PageMark[] = []): PageBlock[] {
    this.walk(nodes, marks);
    this.endLine();
    return this.blocks;
  }

  private walk(nodes: readonly Node[], marks: PageMark[]): void {
    for (const node of nodes) {
      if ('tagName' in node) {
        this.element(node, marks);
      } else if (node.nodeName === '#text' && 'value' in node) {
        this.words.add(node.value, marks);
      }
    }
  }

  private endLine(): void {
    const line = this.words.take();
    if (line.length > 0) {
      this.blocks.push(paragraph(line));
    }
  }

  private put(blocks: readonly PageBlock[]): void {
    this.endLine();
    this.blocks.push(...blocks);
  }

  private inside(nodes: readonly Node[], listDepth = this.listDepth): PageBlock[] {
    return new Flow(this.around, listDepth).read(nodes);
  }

  private element(element: Element, marks: PageMark[]): void {
    const { tagName, childNodes } = element;
    if (UNSEEN.has(tagName)) {
      return;
    }
    if (LOST.has(tagName)) {
      this.around.onLost();
    } else if (BOXES.has(tagName)) {
      this.endLine();
      this.walk(childNodes, marks);
      this.endLine();
    } else if (tagName === 'br') {
      this.words.break();
    } else {
      const block = this.blockOf(element);
      if (block) {
        this.put(block);
      } else {
        this.walk(childNodes, this.marksOf(element, marks));
      }
    }
  }

  /** Undefined for what is only words in a line. */
  private blockOf(element: Element): PageBlock[] | undefined {
    const level = HEADINGS.get(element.tagName);
    return level ? this.heading(element, level) : Flow.BLOCKS.get(element.tagName)?.(this, element);
  }

  private heading({ childNodes }: Element, level: 2 | 3): PageBlock[] {
    const { lines, after } = forBox(this.inside(childNodes));
    const content = lines.flatMap((line, at) => [
      ...(at > 0 ? [{ type: 'hardBreak' as const }] : []),
      ...(line.content ?? []),
    ]);
    const heading = { type: 'heading' as const, attrs: { level }, content };
    return content.length > 0 ? [heading, ...after] : after;
  }

  private quote({ childNodes }: Element): PageBlock[] {
    const { lines, after } = forBox(this.inside(childNodes));
    return lines.length > 0 ? [{ type: 'blockquote', content: lines }, ...after] : after;
  }

  /** A list deeper than a page takes goes on as lines of the one it is in. */
  private list({ tagName, childNodes }: Element): PageBlock[] {
    if (this.listDepth === MAX_LIST_DEPTH) {
      return this.inside(childNodes);
    }
    const items: PageListItem[] = [];
    const rest: PageBlock[] = [];
    for (const node of childNodes) {
      const own = 'tagName' in node && node.tagName === 'li' ? node.childNodes : [node];
      const { lines, after } = forItem(this.inside(own, this.listDepth + 1));
      rest.push(...after);
      if (lines.length > 0) {
        items.push({ type: 'listItem', content: lines });
      }
    }
    const type = tagName === 'ol' ? 'orderedList' : 'bulletList';
    return items.length > 0 ? [{ type, content: items }, ...rest] : rest;
  }

  private lost(): PageBlock[] {
    this.around.onLost();
    return [];
  }

  private picture(element: Element): PageBlock[] {
    const pictureId = this.around.pictureAt(attributeOf(element, 'src') ?? '');
    if (!pictureId) {
      return this.lost();
    }
    const alt = cutText(cleaned(attributeOf(element, 'alt') ?? ''), MAX_PICTURE_TEXT_LENGTH);
    return [{ type: 'image', attrs: { pictureId, alt } }];
  }

  private frame(element: Element): PageBlock[] {
    const url = PageVideoUrl.safeParse(attributeOf(element, 'src'));
    if (!url.success) {
      return this.lost();
    }
    const named = cutText(cleaned(attributeOf(element, 'title') ?? ''), MAX_EMBED_TITLE_LENGTH);
    const title = named || new URL(url.data).hostname;
    return [{ type: 'embed', attrs: { url: url.data, title } }];
  }

  /** A video that is on the web. One in the backup would need a lesson of its own. */
  private video(element: Element): PageBlock[] {
    const sources = element.childNodes.filter(
      (node): node is Element => 'tagName' in node && node.tagName === 'source',
    );
    const url = [element, ...sources]
      .map((one) => PageVideoUrl.safeParse(attributeOf(one, 'src')))
      .find((one) => one.success)?.data;
    return url ? [{ type: 'video', attrs: { url } }] : this.lost();
  }

  private marksOf(element: Element, marks: PageMark[]): PageMark[] {
    const type = MARKS.get(element.tagName);
    const mark = type ? { type } : this.linkOf(element);
    return mark ? [...marks.filter((one) => one.type !== mark.type), mark] : marks;
  }

  private linkOf(element: Element): PageMark | undefined {
    const given = element.tagName === 'a' ? attributeOf(element, 'href') : undefined;
    if (given === undefined) {
      return undefined;
    }
    const href = ContentUrl.safeParse(given.trim());
    if (!href.success) {
      this.around.onLost();
      return undefined;
    }
    return { type: 'link', attrs: { href: href.data } };
  }
}
