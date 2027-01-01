import {
  ContentUrl,
  cutText,
  MAX_ITEM_DESCRIPTION_LENGTH,
  MAX_TITLE_LENGTH,
  NewTitle,
} from '@open-lms/contracts';
import { type CourseFile } from '../format.js';
import { type DraftFiles } from './draft.js';
import { linesOf, pageOf, picturesOf, readText } from './html/page.js';
import { type Activity } from './outline.js';
import { areaOf, type StoredFiles } from './stored-files.js';
import { type Uploads, type Why } from './uploads.js';
import { at, type Element, textAt, type XmlReader } from './xml.js';

export type Lesson = NonNullable<CourseFile['modules']>[number]['lessons'][number];

/** What became of one thing in the backup. It can be a lesson, and not all of it. */
export interface Made {
  lesson?: Lesson;
  whys: Why[];
}

/** A text of Moodle, and where the files are that it shows. */
interface MoodleText {
  text: string;
  format: string;
  area: string;
}

/** Everything that reads the backup or writes the course file. */
export interface Tools {
  xml: XmlReader;
  files: StoredFiles;
  uploads: Uploads;
  draft: DraftFiles;
}

const PLUGIN_FILE = '@@PLUGINFILE@@';
const HIDDEN = '0';
const CUT = '…';
/** Each condition has a type: a date, a grade, a group. */
const CONDITION = /"type"\s*:/;

/** Whether only some people can open it, or from some day. */
export const isRestricted = (availability: string): boolean => CONDITION.test(availability);

/** One line without what cannot be seen or kept. */
export const oneLineOf = (text: string): string =>
  text
    .replace(/\p{Cs}/gu, '')
    .replace(/[\s\p{Cc}]+/gu, ' ')
    .trim();

/** The start of a text that is too long, with a sign that there was more. */
export const shortened = (text: string, most: number): string =>
  text.length > most ? `${cutText(text, most - CUT.length)}${CUT}` : text;

export function titleOf(given: string, otherwise: string): string {
  const title = NewTitle.safeParse(cutText(oneLineOf(given), MAX_TITLE_LENGTH));
  return title.success ? title.data : otherwise;
}

/** Makes a page of a text, with the pictures it shows from the backup. */
export async function pageFrom(
  { files, uploads, draft }: Tools,
  { text, format, area }: MoodleText,
): Promise<{ page?: string; whys: Why[] }> {
  const tree = readText(text, format);
  if (!tree) {
    return { whys: ['too_long'] };
  }
  const names = new Map<string, string | undefined>();
  for (const address of picturesOf(tree)) {
    const isInside = address.startsWith(PLUGIN_FILE);
    const file = isInside ? files.at(area, address.slice(PLUGIN_FILE.length)) : undefined;
    names.set(address, file && (await uploads.picture(file)));
  }
  const whys = new Set<Why>();
  const page = pageOf(tree, {
    pictureAt: (address) => names.get(address),
    onLost: () => whys.add('parts'),
  });
  if (typeof page !== 'string') {
    return { page: draft.addPage(page), whys: [...whys] };
  }
  // It was not empty to those who learned there.
  return { whys: page === 'empty' && whys.size > 0 ? [...whys] : [page] };
}

interface Content {
  content?: Lesson['content'];
  whys: Why[];
}
interface Read {
  tools: Tools;
  /** The element with what the activity says of itself. */
  element: Element | undefined;
  context: string;
}

const textIn = ({ element, context }: Read, name: string): MoodleText => ({
  text: textAt(element, name),
  format: textAt(element, `${name}format`),
  area: areaOf(context, name),
});

const asPage =
  (name: string) =>
  async (read: Read): Promise<Content> => {
    const { page, whys } = await pageFrom(read.tools, textIn(read, name));
    return page ? { content: { kind: 'page', page }, whys } : { whys };
  };

function asLink({ element }: Read): Content {
  const url = ContentUrl.safeParse(textAt(element, 'externalurl'));
  return url.success
    ? { content: { kind: 'link', url: url.data, completionRule: 'on_confirm' }, whys: [] }
    : { whys: ['address'] };
}

async function asFile({ tools, context }: Read): Promise<Content> {
  const files = tools.files.in(areaOf(context, 'content'));
  const main = files.find(({ isMain }) => isMain) ?? files[0];
  const taken = main ? await tools.uploads.lesson(main) : 'missing';
  if (typeof taken === 'string') {
    return { whys: [taken] };
  }
  return { content: taken, whys: files.length > 1 ? ['parts'] : [] };
}

interface Kind {
  otherwise: string;
  read: (read: Read) => Content | Promise<Content>;
  /** A label is its own text. What the others say of themselves comes with the lesson. */
  hasIntro: boolean;
}

const KINDS: ReadonlyMap<string, Kind> = new Map([
  ['page', { otherwise: 'Page', read: asPage('content'), hasIntro: true }],
  ['label', { otherwise: 'Text', read: asPage('intro'), hasIntro: false }],
  ['url', { otherwise: 'Link', read: asLink, hasIntro: true }],
  ['resource', { otherwise: 'File', read: asFile, hasIntro: true }],
]);

interface Intro {
  description: string | null;
  isWhole: boolean;
}

function introOf(read: Read, { hasIntro }: Kind): Intro {
  if (!hasIntro) {
    return { description: null, isWhole: true };
  }
  const { text, format } = textIn(read, 'intro');
  const lost = { any: false };
  const onLost = () => {
    lost.any = true;
  };
  const line = oneLineOf(linesOf(text, format, onLost).join(' '));
  const shown = shortened(line, MAX_ITEM_DESCRIPTION_LENGTH);
  return { description: shown || null, isWhole: shown === line && !lost.any };
}

const settingsIn = (folder: string): string => `${folder}/module.xml`;

/** What the activity says of itself, or why it cannot be read. */
async function rootOf({ xml }: Tools, { folder, kind }: Activity): Promise<Element | Why> {
  const own = `${folder}/${kind}.xml`;
  if ([own, settingsIn(folder)].some((name) => xml.isTooLong(name))) {
    return 'too_long';
  }
  return (await xml.find(own)) ?? 'missing';
}

/**
 * What Moodle says of everything in a course: who can open it, and when. It hides all that is in a
 * hidden section, and keeps what each of them was before in `visibleold`.
 */
async function settingsOf({ xml }: Tools, folder: string, isInHidden: boolean) {
  const settings = await xml.find(settingsIn(folder));
  const before = isInHidden ? textAt(settings, 'visibleold') : '';
  const visible = before || textAt(settings, 'visible');
  const isHidden = [visible, textAt(settings, 'visibleoncoursepage')].includes(HIDDEN);
  return { isHidden, hasCondition: isRestricted(textAt(settings, 'availability')) };
}

/** Whether an activity of this kind has its like here. */
export const canBeLesson = (kind: string): boolean => KINDS.has(kind);

/** Makes a lesson of an activity of such a kind. `isInHidden`: its section is hidden. */
export async function lessonFrom(
  tools: Tools,
  activity: Activity,
  isInHidden: boolean,
): Promise<Made> {
  const kind = KINDS.get(activity.kind);
  if (!kind) {
    return { whys: ['missing'] };
  }
  const root = await rootOf(tools, activity);
  if (typeof root === 'string') {
    return { whys: [root] };
  }
  const context = root.attributes.get('contextid') ?? '';
  const read = { tools, element: at(root, activity.kind), context };
  const { content, whys } = await kind.read(read);
  if (!content) {
    return { whys };
  }
  const { description, isWhole } = introOf(read, kind);
  const { isHidden, hasCondition } = await settingsOf(tools, activity.folder, isInHidden);
  const all = new Set(whys);
  if (!isWhole) {
    all.add('parts');
  }
  if (hasCondition) {
    all.add('restriction');
  }
  const title = titleOf(textAt(read.element, 'name') || activity.title, kind.otherwise);
  return {
    lesson: { title, description, content, ...(isHidden && { hidden: true }) },
    whys: [...all],
  };
}
