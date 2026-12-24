import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { loadSampleCourses } from '../settings.js';

const COMPANY = '0b7c1d52-6f0e-4a35-9c1b-2d8e4f6a7b90';
const LESSON = { type: 'video', title: 'The alarm', url: 'https://example.org/alarm' };
const COURSE = { title: 'Fire safety', modules: [{ title: 'Lessons', items: [LESSON] }] };
let folder: string;

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), 'sample-courses-'));
});
afterAll(() => rm(folder, { recursive: true }));

async function load(text: string) {
  const file = join(folder, `${crypto.randomUUID()}.json`);
  await writeFile(file, text);
  const log = vi.fn();
  const courses = await loadSampleCourses({ LMS_SAMPLE_COURSE_FILE: file }, log);
  return { courses, said: log.mock.calls.map(([line]) => line.msg as string) };
}

const withItem = (change: object) =>
  JSON.stringify({
    courses: [{ ...COURSE, modules: [{ title: 'Lessons', items: [{ ...LESSON, ...change }] }] }],
  });

it('is off without a file, and says nothing', async () => {
  const log = vi.fn();
  expect(await loadSampleCourses({ LMS_SAMPLE_COURSE_FILE: ' ' }, log)).toBeUndefined();
  expect(log).not.toHaveBeenCalled();
});

it('reads the courses in order, and keeps the type, the objectives and the companies', async () => {
  const courses = [
    { ...COURSE, objectives: ['Find the nearest exit'] },
    { ...COURSE, title: 'B', onlyFor: [COMPANY.toUpperCase()] },
  ];
  const read = await load(JSON.stringify({ courses }));
  expect(read.said).toEqual([]);
  expect(read.courses).toMatchObject([
    { title: 'Fire safety', description: null, category: null, objectives: courses[0].objectives },
    {
      title: 'B',
      onlyFor: [COMPANY],
      objectives: [],
      modules: [{ items: [{ type: 'video', description: null }] }],
    },
  ]);
});

it.each(['coach', 'roleplay', 'simulation'])('lets a %s in a frame record', async (type) => {
  const item = { type, openIn: 'frame', mayRecord: true };
  const { courses, said } = await load(withItem(item));
  expect(said).toEqual([]);
  expect(courses?.[0].modules[0].items[0]).toMatchObject(item);
});

it.each([
  ['not JSON', '{', /not valid JSON/],
  ['no course', '{"courses":[]}', /courses/],
  ['http', withItem({ url: 'http://example.org/a' }), /modules\.0\.items\.0\.url: Give an https/],
  ['no title', withItem({ title: '' }), /items\.0\.title/],
  ['another type', withItem({ type: 'quiz' }), /items\.0\.type/],
  ['another place to open', withItem({ openIn: 'window' }), /items\.0\.openIn/],
  ['a video that records', withItem({ openIn: 'frame', mayRecord: true }), /0\.mayRecord: Only/],
  [
    'a page that records',
    withItem({ type: 'link', openIn: 'frame', mayRecord: true }),
    /0\.mayRec/,
  ],
  ['a coach in a tab that records', withItem({ type: 'coach', mayRecord: true }), /0\.mayRecord/],
  [
    'too many objectives',
    JSON.stringify({ courses: [{ ...COURSE, objectives: Array(9).fill('A') }] }),
    /0\.objectives/,
  ],
  ['another field', withItem({ secret: 'x' }), /not known/],
  ['no company named', JSON.stringify({ courses: [{ ...COURSE, onlyFor: [] }] }), /0\.onlyFor/],
  [
    'an address of a company',
    JSON.stringify({ courses: [{ ...COURSE, onlyFor: [COMPANY, 'oak-school'] }] }),
    /onlyFor\.1: Give the id of a company, not its address/,
  ],
  ['the same title twice', JSON.stringify({ courses: [COURSE, COURSE] }), /same title/],
])('refuses a file with %s, and says where', async (_what, text, words) => {
  const { courses, said } = await load(text);
  expect(courses).toBeUndefined();
  expect(said).toHaveLength(1);
  expect(said[0]).toMatch(words);
  expect(said[0]).toMatch(/^LMS_SAMPLE_COURSE_FILE/);
  expect(said[0]).not.toContain('example.org');
});

it('says so when the file is not there', async () => {
  const log = vi.fn();
  const env = { LMS_SAMPLE_COURSE_FILE: join(folder, 'missing.json') };
  expect(await loadSampleCourses(env, log)).toBeUndefined();
  expect(log.mock.calls[0][0].msg).toMatch(/cannot be read/);
});
