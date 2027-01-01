import { describe, expect, it } from 'vitest';
import { GIVEN_TABLES, type PersonRow } from '@open-lms/db';
import { readZip } from '../../__tests__/read-zip.js';
import { personFile } from '../file.js';
import { SECTIONS } from '../sections.js';

const AT = new Date('2026-12-26T10:20:30Z');
const SCRIPT = '<script>alert("1")</script>';

async function fileWith(rows: Record<string, PersonRow[]>) {
  const file = personFile(AT);
  for (const given of GIVEN_TABLES) {
    await file.take(given, rows[given.as] ?? []);
  }
  return readZip(Buffer.concat(await file.finish()));
}

describe('the sections of the page', () => {
  it('has one for each table that is given, and shows only what is read', () => {
    expect(Object.keys(SECTIONS).sort()).toEqual(GIVEN_TABLES.map(({ as }) => as).sort());
    for (const { as, gives, reads = {} } of GIVEN_TABLES) {
      const read = [...gives, ...Object.keys(reads)];
      const shown = SECTIONS[as].columns.map(([name]) => name);
      expect(shown.filter((name) => !read.includes(name))).toEqual([]);
    }
  });
});

describe('the file', () => {
  it('has a page and five JSON files, with a list for each table also when it is empty', async () => {
    const files = await fileWith({});
    expect(Object.keys(files)).toEqual([
      'index.html',
      'person.json',
      'learning.json',
      'lesson-data.json',
      'services.json',
      'log.json',
    ]);
    const lists = ['person', 'learning', 'lesson-data', 'services', 'log'].flatMap((name) =>
      Object.entries(JSON.parse(files[`${name}.json`]) as object),
    );
    expect(lists).toEqual(GIVEN_TABLES.map(({ as }) => [as, []]));
  });

  it('escapes everything on the page, and keeps it as it is in the JSON', async () => {
    const files = await fileWith({
      details: [{ display_name: SCRIPT, email: `"'&@example.test` }],
      enrollments: [{ course: SCRIPT, created_at: '2026-12-01T10:00:00.5+00:00', due_at: null }],
      log: [{ action: 'enrolment.added', by: 'an admin', team: SCRIPT }],
    });
    const page = files['index.html'];
    expect(page).not.toMatch(/<script/i);
    expect(page.split('&lt;script&gt;alert(&quot;1&quot;)&lt;/script&gt;')).toHaveLength(4);
    expect(page).toContain('<td>&quot;&#39;&amp;@example.test</td>');
    expect(page).toContain('<td>2026-12-01 10:00 UTC</td><td>–</td>');
    expect(page).toContain('<td>Enrollment added</td>');
    expect(JSON.parse(files['person.json'])).toMatchObject({ details: [{ display_name: SCRIPT }] });
  });

  it('names both changes to a personal connection on the page', async () => {
    const files = await fileWith({
      log: [
        { action: 'connector.own_connected', by: 'the person' },
        { action: 'connector.own_disconnected', by: 'the person' },
      ],
    });
    expect(files['index.html']).toContain(
      '<td>Connected a personal account</td><td>the person</td>',
    );
    expect(files['index.html']).toContain(
      '<td>Disconnected a personal account</td><td>the person</td>',
    );
  });

  it('loads nothing, and says what is not in it', async () => {
    const page = (await fileWith({ scorm: [{ live: { a: SCRIPT } }] }))['index.html'];
    expect(page).toContain(`content="default-src 'none'; style-src 'unsafe-inline'"`);
    expect(page).not.toMatch(/\b(src|href|url|@import)\b\s*[=(]/i);
    expect(page).toContain('<p>1, in lesson-data.json.</p>');
    for (const words of [
      'passwords',
      'calendar app',
      'keys of connected services',
      'courses, settings and other people',
      'coach',
    ]) {
      expect(page.split('What is not in this file')[1]).toContain(words);
    }
  });
});

it('says in the file of an admin that the private notes are not in it', async () => {
  const pageOf = async (own: boolean) => {
    const file = personFile(AT);
    for (const given of GIVEN_TABLES.filter(({ onlyForOneself }) => own || !onlyForOneself)) {
      await file.take(given, []);
    }
    return (await readZip(Buffer.concat(await file.finish())))['index.html'];
  };
  expect(await pageOf(false)).toContain('<li>The private notes this person wrote');
  expect(await pageOf(false)).not.toContain('<h2>Your own notes</h2>');
  expect(await pageOf(true)).toContain('<h2>Your own notes</h2>');
  expect(await pageOf(true)).not.toContain('The private notes this person wrote');
});

it('gives other requests a turn before turning more saved state into JSON', async () => {
  const file = personFile(AT);
  const scorm = GIVEN_TABLES.find(({ as }) => as === 'scorm')!;
  await file.take(scorm, [{ live: 'first' }]);
  let ready = false;
  setImmediate(() => {
    ready = true;
  });
  await file.take(scorm, [
    {
      get live() {
        return ready;
      },
    },
  ]);
  const files = await readZip(Buffer.concat(await file.finish()));
  expect(JSON.parse(files['lesson-data.json'])).toEqual({
    scorm: [{ live: 'first' }, { live: true }],
  });
});
