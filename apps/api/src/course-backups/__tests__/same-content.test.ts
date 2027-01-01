import { randomBytes } from 'node:crypto';
import { type CourseContents } from '@open-lms/db';
import { expect, it } from 'vitest';
import { type ZipEntry } from '../../course-file/zip-writer.js';
import { seal } from '../../lti/sealing.js';
import { notedEntries } from '../same-content.js';

const KEY = randomBytes(32);

interface Course {
  params?: string;
  title?: string;
  page?: string;
}

/** The entries of a course with a lesson in an outside tool, sealed as they are for each file. */
async function read({ params = '{"url":"one"}', title = 'Fire', page = 'Run' }: Course = {}) {
  const tool = { ltiToolId: 'tool', ltiParams: params };
  const contents = { course: { ltiToolId: null, ltiParams: null }, items: [tool] };
  const content = { kind: 'tool', choice: seal(params, 'choice:one', KEY) };
  const file = (name: string, text: string): ZipEntry => ({
    name,
    size: Buffer.byteLength(text),
    bytes: [Buffer.from(text)],
  });
  async function* entries() {
    yield file('course.json', JSON.stringify({ title, lessons: [{ content }] }));
    yield file('pages/1.json', page);
  }
  const noted = notedEntries(contents as unknown as CourseContents, entries());
  let bytes = '';
  for await (const entry of noted.entries) {
    for await (const chunk of entry.bytes) {
      bytes += chunk.toString();
    }
  }
  return { bytes, digest: noted.digest() };
}

it('is the same for a course that did not change, though its tool is sealed anew', async () => {
  const [one, other] = [await read(), await read()];
  expect(other.bytes).not.toBe(one.bytes);
  expect(other.digest).toBe(one.digest);
  expect(one.bytes).toContain('"choice":"');
});

it.each([{ params: '{"url":"two"}' }, { title: 'Ice' }, { page: 'Walk' }])(
  'is another one after a change (%j)',
  async (change) => {
    expect((await read(change)).digest).not.toBe((await read()).digest);
  },
);
