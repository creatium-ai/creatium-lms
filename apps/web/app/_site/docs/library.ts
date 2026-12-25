import 'server-only';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { siteBrand } from '../settings';
import { slug } from './markdown';
import { GUIDE_GROUPS, type Guide } from './menu';

/** A guide with its text, and where it stands in the menu. */
export interface GuidePage extends Guide {
  group: string;
  markdown: string;
  /** Its first line of text. */
  lead: string;
}

const FOLDER = join(process.cwd(), 'app', '_site', 'docs', 'guides');

const plain = (text: string): string =>
  text.replace(/^#+ |^- |^\d+\. |[*`]/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');

const isText = (line: string): boolean => line.trim() !== '' && !line.startsWith('#');

async function readGuide(guide: Guide, group: string): Promise<GuidePage> {
  const text = await readFile(join(FOLDER, `${guide.file}.md`), 'utf8');
  const markdown = text.replace(/\r\n/g, '\n').replaceAll('{{name}}', siteBrand().name);
  return { ...guide, group, markdown, lead: plain(markdown.split('\n').find(isText) ?? '') };
}

let kept: Promise<GuidePage[]> | undefined;

/** Every guide, in menu order. The first one is the start of the docs. */
export const allGuides = (): Promise<GuidePage[]> =>
  (kept ??= Promise.all(
    GUIDE_GROUPS.flatMap(({ title, pages }) => pages.map((page) => readGuide(page, title))),
  ));

export const pathOf = (file: string): string =>
  file === GUIDE_GROUPS[0]?.pages[0]?.file ? '/docs' : `/docs/${file}`;

/** All guides as one text, for an assistant. */
export const allMarkdown = async (): Promise<string> =>
  (await allGuides()).map((guide) => `<!-- ${guide.file}.md -->\n${guide.markdown}`).join('\n\n');

type SearchLine = [part: string, id: string, text: string];

const cellsAsText = (line: string): string =>
  plain(line)
    .replace(/^\| *| *\|$/g, '')
    .replace(/ *\| */g, ': ');

function searchLines(markdown: string): SearchLine[] {
  const lines: SearchLine[] = [];
  let part = '';
  let code = false;
  for (const line of markdown.split('\n')) {
    code = line.startsWith('```') ? !code : code;
    part = (code ? null : /^## (.*)/.exec(line)?.[1]) ?? part;
    if (line.trim() && !/^(```|# |\|[-| ]+\|$)/.test(line)) {
      lines.push([part, part && `s-${slug(part)}`, cellsAsText(line)]);
    }
  }
  return lines;
}

/** What the search box looks through. */
export const searchIndex = async () =>
  (await allGuides()).map(({ title, group, file, markdown }) => ({
    title,
    group,
    path: pathOf(file),
    lines: searchLines(markdown),
  }));
