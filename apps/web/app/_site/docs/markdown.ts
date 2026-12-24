import { escape } from '../document';

/** What the guides are written in: a small part of Markdown, and nothing from a visitor. */
export interface Rendered {
  html: string;
  headings: { id: string; html: string }[];
}

export interface GuideLinks {
  /** The address of another guide. */
  to: (file: string) => string;
  /** The logo on that guide's card, if it has one. */
  logoOf: (file: string) => string | undefined;
}

export const slug = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const icon = (path: string, size: number, width = 2): string =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" aria-hidden="true">${path}</svg>`;
export const CHEVRON = icon('<path d="m5 9 7 7 7-7"/>', 14, 2.2);
const INFO = icon('<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>', 18);
const CODE_NAMES: Readonly<Record<string, string>> = {
  bash: 'Terminal',
  text: 'Text',
  dotenv: 'Settings',
};

function inline(text: string, to: GuideLinks['to']): string {
  return escape(text)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label: string, url: string) => {
      const guide = /^([\w-]+)\.md(?:#([\w-]+))?$/.exec(url);
      if (guide) {
        return `<a href="${to(guide[1]!)}${guide[2] ? `#s-${guide[2]}` : ''}">${label}</a>`;
      }
      return url.startsWith('https:') ? `<a href="${url}">${label}</a>` : label;
    });
}

type Tag = 'ol' | 'ul' | 'div';

/** Reads the lines one block at a time. Each `take…` says whether the line was its kind. */
class Page {
  html = '';
  readonly headings: Rendered['headings'] = [];
  private at = 0;
  private open: Tag | null = null;
  private inItem = false;
  private leadNext = false;
  private codes = 0;

  constructor(
    private readonly lines: readonly string[],
    private readonly links: GuideLinks,
  ) {}

  read(): Rendered {
    for (; this.at < this.lines.length; this.at++) {
      const line = this.lines[this.at]!;
      const known =
        this.takeCode(line) ||
        this.takeTable(line) ||
        this.takeHeading(line) ||
        this.takeItem(line);
      if (!known && line.trim()) {
        this.paragraph(line);
      }
    }
    this.close();
    return { html: this.html, headings: this.headings };
  }

  private text(line: string): string {
    return inline(line, this.links.to);
  }

  private endItem(): void {
    this.html += this.inItem ? '</li>' : '';
    this.inItem = false;
  }

  private close(): void {
    this.endItem();
    this.html += this.open ? `</${this.open}>` : '';
    this.open = null;
  }

  private list(tag: Tag, attributes = ''): void {
    this.endItem();
    if (this.open !== tag) {
      this.close();
      this.html += `<${tag}${attributes}>`;
      this.open = tag;
    }
  }

  /** Code and tables stay inside the step above them. */
  private closeUnlessStep(): void {
    if (this.open !== 'ol') {
      this.close();
    }
  }

  private takeCode(line: string): boolean {
    if (!line.startsWith('```')) {
      return false;
    }
    this.closeUnlessStep();
    const fence = this.lines.indexOf('```', this.at + 1);
    const end = fence === -1 ? this.lines.length : fence;
    const code = escape(this.lines.slice(this.at + 1, end).join('\n'));
    const id = `code-${this.codes++}`;
    this.html += `<div class="code"><div>${CODE_NAMES[line.slice(3)] ?? 'Code'}<button data-copy="${id}">Copy</button></div><pre id="${id}" tabindex="0"><code>${code}</code></pre></div>`;
    this.at = end;
    return true;
  }

  private takeTable(line: string): boolean {
    if (!line.startsWith('|')) {
      return false;
    }
    this.closeUnlessStep();
    const rest = this.lines.slice(this.at);
    const length = rest.findIndex((row) => !row.startsWith('|'));
    const rows = rest.slice(0, length === -1 ? undefined : length).map((row) =>
      row
        .slice(1, -1)
        .split('|')
        .map((cell) => this.text(cell.trim())),
    );
    this.at += rows.length - 1;
    const cells = (row: string[], tag: string) =>
      `<tr>${row.map((cell) => `<${tag}>${cell}</${tag}>`).join('')}</tr>`;
    const [head = [], , ...body] = rows;
    this.html += `<div class="scroll"><table><thead>${cells(head, 'th')}</thead><tbody>${body.map((row) => cells(row, 'td')).join('')}</tbody></table></div>`;
    return true;
  }

  private takeHeading(line: string): boolean {
    const match = /^(#+) (.*)/.exec(line);
    if (!match) {
      return false;
    }
    this.close();
    const level = match[1]!.length;
    const html = this.text(match[2]!);
    const id = `s-${slug(match[2]!)}`;
    if (level === 2) {
      this.headings.push({ id, html });
    }
    this.html += level > 1 ? `<h${level} id="${id}">${html}</h${level}>` : `<h1>${html}</h1>`;
    this.leadNext = level === 1;
    return true;
  }

  private takeItem(line: string): boolean {
    const card = /^- \[([^\]]+)\]\(([\w-]+)\.md\): (.*)/.exec(line);
    if (card) {
      this.card(card[1]!, card[2]!, card[3]!);
      return true;
    }
    const item = /^(\d+\.|-) (.*)/.exec(line);
    if (!item) {
      return false;
    }
    // A paragraph ends a list, so the steps after it go on from their own number.
    const first = Number.parseInt(item[1]!, 10);
    const from = first > 1 ? ` start="${first}" style="counter-reset: n ${first - 1}"` : '';
    this.list(item[1] === '-' ? 'ul' : 'ol', from);
    this.html += `<li>${this.text(item[2]!)}`;
    this.inItem = true;
    return true;
  }

  private card(title: string, file: string, about: string): void {
    this.list('div', ' class="cards"');
    const logo = this.links.logoOf(file);
    const picture = logo ? `<i><img src="/assets/site/img/${logo}.svg" alt=""></i>` : '';
    this.html += `<a href="${this.links.to(file)}">${picture}<b>${escape(title)}</b><span>${this.text(about)}</span></a>`;
  }

  private paragraph(line: string): void {
    this.close();
    if (line.startsWith('**Status')) {
      this.html += `<p class="note">${INFO}<span>${this.text(line)}</span></p>`;
    } else if (this.leadNext) {
      this.html += `<p class="lead">${this.text(line)}</p><!--acts-->`;
    } else {
      this.html += `<p>${this.text(line)}</p>`;
    }
    this.leadNext = false;
  }
}

/** The page's HTML and its second-level headings. `<!--acts-->` marks where the buttons go. */
export const render = (markdown: string, links: GuideLinks): Rendered =>
  new Page(markdown.split(/\r?\n/), links).read();
