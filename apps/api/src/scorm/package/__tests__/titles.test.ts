import { MAX_TITLE_LENGTH } from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import { courseXml } from '../../../cmi5/__tests__/cmi5-world.js';
import { CMI5_MANIFEST } from '../../../cmi5/course-structure.js';
import { DEFAULT_LIMITS } from '../limits.js';
import { SCORM_MANIFEST } from '../manifest.js';
import { manifest12, manifest2004 } from './packages.js';

const MOST = 'x'.repeat(MAX_TITLE_LENGTH);
const LONG = `${MOST} and more`;
const untitled12 = manifest12().replace('Fire safety basics', '');
const untitled2004 = manifest2004().replace('Ladders', '');
const read = (xml: string) => SCORM_MANIFEST.read(xml, DEFAULT_LIMITS);
const readCmi5 = (xml: string) => CMI5_MANIFEST.read(xml, DEFAULT_LIMITS);

describe('a title from a manifest is as long as that of a lesson may be', () => {
  it.each([
    ['a SCORM 1.2 lesson', manifest12().replace('Fire safety basics', LONG)],
    ['a SCORM 1.2 lesson without one', untitled12.replace('Fire safety', LONG)],
    ['a SCORM 2004 lesson', manifest2004().replace('Ladders', LONG)],
    ['a SCORM 2004 lesson without one', untitled2004.replace('Safety', LONG)],
  ])('for %s', (_what, xml) => {
    expect(read(xml).title).toBe(MOST);
  });

  it('for a folder of lessons, and for those after it', () => {
    const lesson = '<item identifier="a" identifierref="res2"><title>A</title></item>';
    const folder = `<item identifier="f"><title>${LONG}</title>${lesson}</item>`;
    const after = lesson.replace('"a"', '"b"');
    const xml = manifest12('index.html', `${folder}${after}`).replace('Fire safety', LONG);
    expect(read(xml).groups?.map(({ title }) => title)).toEqual([null, MOST, MOST]);
  });

  it.each([
    ['its course', courseXml().replace('Ladder safety', LONG)],
    ['its lesson', courseXml().replace('Ladder safety', '').replace('Ladders', LONG)],
  ])('for a cmi5 package that is called as %s', (_what, xml) => {
    expect(readCmi5(xml).title).toBe(MOST);
  });

  it('and is not cut through the middle of a character', () => {
    const start = 'x'.repeat(MAX_TITLE_LENGTH - 1);
    const xml = manifest12().replace('Fire safety basics', `${start}\u{1f525}`);
    expect(read(xml).title).toBe(start);
  });

  it('and stays as it is when it is short enough', () => {
    const title = `${'x'.repeat(MAX_TITLE_LENGTH - 2)}\u{1f525}`;
    expect(read(manifest12().replace('Fire safety basics', title)).title).toBe(title);
  });
});
