// @vitest-environment node
import { ERROR_CODES } from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import { notDownloaded } from '../../_copy/course-file';
import { refusalText } from '../refusals';

const said = (code: string, problems: string[] = [], allSent = true) =>
  refusalText({ ok: false, code, problems, allSent });

describe('why no course was made', () => {
  it.each([
    ['course.json.version', /newer version of the LMS/],
    ['course.json.modules.0.title', /What is wrong is in course\.json\.modules\.0\.title\./],
    ['course.json.modules.0.lessons.1.content.kind', /What is wrong is in module 1, lesson 2\./],
    ['videos/1.mp4', /^The video in it is damaged, or larger than this LMS takes/],
    ['videos/1.de.vtt', /What is wrong is in videos\/1\.de\.vtt\./],
    ['packages/2', /What is wrong is in packages\/2\./],
    ['packages/2/imsmanifest.xml', /What is wrong is in packages\/2\/imsmanifest\.xml\./],
    ['notes.txt', /What is wrong is in notes\.txt\./],
    ['__MACOSX/._course.json', /What is wrong is in __MACOSX\/\._course\.json\./],
  ])('names the place in the file: %s', (problem, words) => {
    expect(said('package_refused', [problem])).toMatch(words);
  });

  it.each([
    ['all of the file', 'file'],
    ['a name too long to read', 'x'.repeat(256)],
    ['nothing', ''],
  ])('names no place for %s', (_what, problem) => {
    expect(said('package_refused', [problem])).toMatch(
      /^Something in it is not as it should be\. Download it again, then choose that file\.$/,
    );
  });

  it('says that all packages together are too much, which another download does not change', () => {
    const text = said('package_refused', ['packages']);
    expect(text).toMatch(/^Its packages have more lessons, files or details together/);
    expect(text).not.toMatch(/again/);
  });

  it('says that the course may be there when the answer is lost after the last byte', () => {
    expect(said('unreachable')).toMatch(/may be in your list already/);
    expect(said('unreachable', [], false)).toMatch(/could not be reached/);
  });

  it.each(['internal', 'database_unavailable'])(
    'says the same when the server failed after saving (%s)',
    (code) => {
      expect(said(code, [], false)).toMatch(/may be in your list already/);
    },
  );

  it('says that the same file can be sent again without making the course twice', () => {
    expect(said('unreachable')).toContain(
      'Choose the same file again on this page so you do not get the course twice.',
    );
    expect(said('conflict')).toMatch(/has been deleted since/);
  });

  it('says how much the company may store', () => {
    const text = refusalText({
      ...{ ok: false, code: 'company_storage_limit', problems: [] },
      ...{ limit: 500, allSent: true },
    });
    expect(text).toMatch(/limit of 500 MB/);
  });

  it('says how many categories the company may have', () => {
    const text = refusalText({
      ...{ ok: false, code: 'company_categories_limit', problems: [] },
      ...{ limit: 200, allSent: true },
    });
    expect(text).toMatch(/limit of 200 course categories/);
  });

  it.each(ERROR_CODES)('has words for %s, and none about a package', (code) => {
    const text = said(code);
    expect(text.length).toBeGreaterThan(20);
    expect(text).not.toMatch(/package/i);
  });
});

it('names all that can make a course too large for one file', () => {
  const text = notDownloaded('payload_too_large');
  for (const what of ['512 MB', 'too many files', 'too much text', 'details in its packages']) {
    expect(text).toContain(what);
  }
});
