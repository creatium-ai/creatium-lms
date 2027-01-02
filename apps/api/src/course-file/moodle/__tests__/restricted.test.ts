import { buffer } from 'node:stream/consumers';
import { parseXml } from '@open-lms/standards';
import { describe, expect, it } from 'vitest';
import { convertMoodle } from '../convert.js';
import { isRestricted, isSectionRestricted } from '../restricted.js';
import { entriesOf, tarOf, withFile } from './backup-builder.js';

const elementOf = (body: string) => {
  const parsed = parseXml(`<module id="1">${body}</module>`, { maxLength: 5000, maxDepth: 9 });
  if (!parsed.ok) {
    throw new Error(parsed.message);
  }
  return parsed.root;
};
/** As Moodle 2.6 writes it for a page that is open to everyone. */
const OPEN =
  '<groupingid>0</groupingid><groupmembersonly>0</groupmembersonly><availablefrom>0</availablefrom>' +
  '<availableuntil>0</availableuntil><showavailability>1</showavailability>';
const GRADE =
  '<availability id="1"><sourcecmid>$@NULL@$</sourcecmid><gradeitemid>3</gradeitemid></availability>';
const FIELD =
  '<availability_field id="1"><userfield>email</userfield><value>@</value></availability_field>';
const inInfo = (body: string) => `<availability_info>${body}</availability_info>`;
const from = (day: number) => `<availablefrom>${day}</availablefrom>`;

describe('whether a backup limits who can open something', () => {
  it.each([
    ['nothing', ''],
    ['no limit in Moodle 2.6', `${OPEN}${inInfo('')}`],
    ['no value', '<availability>$@NULL@$</availability>'],
    ['no condition', '<availability>{"op":"&amp;","c":[],"showc":[]}</availability>'],
    ['a grouping that only sorts the groups', '<groupingid>4</groupingid>'],
  ])('is no for an activity with %s', (_what, body) => {
    expect(isRestricted(elementOf(body))).toBe(false);
  });

  it.each([
    ['a condition since 2.7', '<availability>{"c":[{"type":"date","t":1}]}</availability>'],
    ['a first day', from(1893456000)],
    ['a last day', '<availableuntil>1893456000</availableuntil>'],
    ['its group only', '<groupmembersonly>1</groupmembersonly>'],
    ['a grade', inInfo(GRADE)],
    ['a field of the person', inInfo(FIELD)],
  ])('is yes for an activity with %s', (_what, body) => {
    expect(isRestricted(elementOf(body))).toBe(true);
  });

  it.each([
    ['a condition since 2.7', '<availabilityjson>{"c":[{"type":"group"}]}</availabilityjson>'],
    ['a first day', from(1417737600)],
    ['a grouping', '<groupingid>1</groupingid>'],
    ['a grade', GRADE],
    ['a field of the person', FIELD],
  ])('is yes for a section with %s', (_what, body) => {
    expect(isSectionRestricted(elementOf(body))).toBe(true);
  });

  it('is no for a section of 2.6 without a limit, and where there is no file', () => {
    expect(isSectionRestricted(elementOf(OPEN))).toBe(false);
    expect(isSectionRestricted(undefined)).toBe(false);
    expect(isRestricted(undefined)).toBe(false);
  });
});

it('names a page of Moodle 2.6 that had a limit, and keeps the page', async () => {
  const content = '<p>Stairs</p>';
  const pages = ['Open', 'From 2030'].map((name) => ({ kind: 'page', name, values: { content } }));
  const name = 'activities/page_2/module.xml';
  const limited = `<module id="2"><visible>1</visible>${from(1893456000)}</module>`;
  const backup = {
    sections: [{ name: 'Start', activities: pages }],
    more: [{ name, data: limited }],
  };
  expect(entriesOf(backup).filter((one) => one.name === name)).toHaveLength(1);
  const here = { maxVideoBytes: 1, maxLessonFileBytes: 1 };
  const made = await withFile(tarOf(entriesOf(backup)), async (path) => {
    const { leftOut, listing } = await convertMoodle(path, here);
    const course = listing.files.find((one) => one.name === 'course.json');
    return { leftOut, course: course && String(await buffer(listing.open(course))) };
  });
  expect(made.leftOut).toEqual({
    count: 1,
    first: [{ section: 'Start', title: 'From 2030', kind: 'page', why: 'restriction' }],
  });
  const [module] = JSON.parse(made.course ?? '').modules;
  expect(module.lessons.map(({ title }: { title: string }) => title)).toEqual(
    pages.map((page) => page.name),
  );
});
