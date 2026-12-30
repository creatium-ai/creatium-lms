import { describe, expect, it } from 'vitest';
import { SCORM_MANIFEST } from '../manifest.js';
import { DEFAULT_LIMITS } from '../limits.js';
import { imported, withManifest } from './importing.js';
import { manifest12, manifest2004, refusalOf, SECOND_SCO } from './packages.js';

const TWO = { name: 'two.html', data: 'x' };
const lesson = (id: string, below = '') =>
  `<item identifier="${id}" identifierref="res2"><title>${id}</title>${below}</item>`;
const folder = (id: string, below: string) =>
  `<item identifier="${id}"><title>${id}</title>${below}</item>`;

const read = async (extra: string) =>
  (await imported([...withManifest(manifest12('index.html', extra)), TWO])).launch;
const outline = async (extra: string) =>
  (await read(extra)).groups?.map(({ title, lessons }) => [title, lessons.map((l) => l.title)]);

describe('a package with several lessons', () => {
  it('gives each its own file, title and settings, in the order of the package', async () => {
    const launch = await read(SECOND_SCO);
    expect(launch).toMatchObject({
      title: 'Fire safety basics',
      packageTitle: 'Fire safety',
      otherLaunchFiles: ['two.html'],
    });
    expect(launch.groups).toMatchObject([
      {
        title: null,
        lessons: [
          { itemIdentifier: 'item1', launchFile: 'index.html', settings: { masteryScore: 80 } },
          { itemIdentifier: 'item2', launchFile: 'two.html', settings: { masteryScore: null } },
        ],
      },
    ]);
  });

  it('makes a module of each folder at the top, with all that is in it', async () => {
    const deep = folder('Tools', lesson('A') + folder('More', lesson('B')));
    expect(await outline(deep + folder('Empty', '') + folder('Rules', lesson('C')))).toEqual([
      [null, ['Fire safety basics']],
      ['Tools', ['A', 'B']],
      ['Rules', ['C']],
    ]);
  });

  it('calls loose lessons after a folder what the package is called', async () => {
    const extra = folder('Tools', lesson('A')) + lesson('B') + lesson('C');
    expect(await outline(extra)).toEqual([
      [null, ['Fire safety basics']],
      ['Tools', ['A']],
      ['Fire safety', ['B', 'C']],
    ]);
  });

  it('leaves a hidden lesson out, and says so', async () => {
    const hidden = lesson('A').replace('<item', '<item isvisible="false"');
    const launch = await read(hidden + lesson('B'));
    expect(launch.groups?.[0]?.lessons.map((l) => l.title)).toEqual(['Fire safety basics', 'B']);
    expect(launch.warnings).toContain('hidden-lesson-left-out');
    expect((await read(lesson('B'))).warnings).not.toContain('hidden-lesson-left-out');
  });

  it('keeps hidden lessons when there are no others', async () => {
    const xml = manifest12().replace('<item', '<item isvisible="false"');
    const { launch } = await imported(withManifest(xml));
    expect(launch).toMatchObject({ title: 'Fire safety basics', warnings: [] });
  });

  it('follows a rule from the package', async () => {
    const rule = '<adlcp:prerequisites type="aicc_script">item1</adlcp:prerequisites>';
    const launch = await read(lesson('A', rule));
    expect(launch.warnings).toEqual(['prerequisite:We follow the rule for "A".']);
    expect(launch.groups?.[0].lessons[1].lessonOrder?.rule).toEqual({ id: 'item1' });
    expect((await read(lesson('A'))).warnings).not.toContain('prerequisites-not-enforced');
  });

  it.each([
    ['A', 'itself'],
    ['unknown', 'missing'],
    ['item1 &amp; ~item1', 'cannot all'],
    ['item1 |', 'incorrectly'],
  ])('explains %s', async (script, reason) => {
    const result = await read(
      lesson('A', '<adlcp:prerequisites type="aicc_script">' + script + '</adlcp:prerequisites>'),
    );
    expect(result.warnings[0]).toContain(reason);
    expect(result.warnings[0]).toContain('"A"');
    expect(result.groups?.[0].lessons[1].lessonOrder?.rule).toBeUndefined();
  });
  it('checks hidden lessons, script types, cycles and folder members', async () => {
    const asks = (id: string, type = 'aicc_script') =>
      '<adlcp:prerequisites type="' + type + '">' + id + '</adlcp:prerequisites>';
    const extra =
      lesson('A', asks('B')) +
      lesson('B', asks('A')) +
      lesson('C', asks('A', 'other')) +
      lesson('H').replace('<item', '<item isvisible="false"') +
      lesson('D', asks('H')) +
      folder('F', lesson('E') + lesson('G')) +
      lesson('Z', asks('F'));
    const result = await read(extra);
    expect(result.warnings.filter((note) => note.includes('each other'))).toHaveLength(2);
    expect(result.warnings.join()).toContain('script type');
    expect(result.warnings.join()).toContain('hidden and left out');
    expect(result.groups?.at(-1)?.lessons[0].lessonOrder?.rule).toEqual({
      minimum: 2,
      of: [{ id: 'E' }, { id: 'G' }],
    });
  });
  it('is read the same way in SCORM 2004', async () => {
    const second = '<item identifier="item2" identifierref="res1"><title>Again</title></item>';
    const xml = manifest2004().replace('</organization>', `${second}</organization>`);
    const { launch } = await imported(withManifest(xml));
    expect(launch).toMatchObject({ title: 'Ladders', packageTitle: 'Safety' });
    expect(launch.groups).toMatchObject([
      {
        title: null,
        lessons: [
          { title: 'Ladders', settings: { scormVersion: '2004', completionThreshold: 0.9 } },
          { title: 'Again', settings: { scormVersion: '2004', completionThreshold: null } },
        ],
      },
    ]);
  });

  it('is refused when the file of any of them is missing', async () => {
    const work = imported(withManifest(manifest12('index.html', SECOND_SCO)));
    expect(await refusalOf(work)).toBe('launch_file_missing');
  });
});

it('bounds the total work for a deep package of adversarial rules', () => {
  const expression =
    'L0="p" &amp; L1="f" &amp; L2="b" &amp; L3="i" &amp; L4="c" &amp; (' +
    Array(505).fill('Z').join('|') +
    ') &amp; item1 &amp; ~item1';
  const rule = '<adlcp:prerequisites type="aicc_script">' + expression + '</adlcp:prerequisites>';
  let tree =
    lesson('Z') +
    Array.from({ length: 198 }, (_, i) =>
      lesson('L' + i, rule.replace('L0=', 'L' + ((i + 1) % 198) + '=')),
    ).join('');
  for (let i = 0; i < 16; i++) {
    tree = folder('F' + i, tree);
  }
  const xml = manifest12('index.html', tree);
  const start = performance.now();
  const result = SCORM_MANIFEST.read(xml, DEFAULT_LIMITS);
  expect(performance.now() - start).toBeLessThan(800);
  expect(result.warnings).toHaveLength(198);
  expect(result.warnings.some((note) => note.includes('too complex'))).toBe(true);
});
