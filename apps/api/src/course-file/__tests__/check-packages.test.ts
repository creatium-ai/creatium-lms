import { describe, expect, it } from 'vitest';
import { courseXml } from '../../cmi5/__tests__/cmi5-world.js';
import { DEFAULT_LIMITS } from '../../scorm/package/limits.js';
import { checkPackages } from '../check-packages.js';
import { MAX_LISTED_BYTES, MAX_LISTED_FILES } from '../limits.js';
import { courseOf, filesOf, LESSONS } from './one-package.js';

const course = courseOf({ kind: 'cmi5', package: 'packages/1' });
/** Files of the package besides its manifest and its page. */
const more = async (names: readonly string[]) => {
  const { files } = await filesOf('cmi5.xml', courseXml());
  const { files: like } = files.listing;
  const all = names.map((name) => ({ ...like[1], name: `packages/1/${name}` }));
  return filesOf('cmi5.xml', courseXml(), { more: all });
};
const numbered = (count: number) => Array.from({ length: count }, (_, at) => `${at}.txt`);

describe('one package of a course file', () => {
  const { maxFiles, maxNameBytes } = DEFAULT_LIMITS;

  it.each([
    ['more files', numbered(maxFiles - 1)],
    ['a longer name', ['n'.repeat(maxNameBytes + 1)]],
  ])('is refused with %s than an upload of it may have', async (_what, names) => {
    const { files, open } = await more(names);
    await expect(checkPackages(files, course)).rejects.toMatchObject({
      message: 'This package has more files, or longer names, than allowed',
      details: [{ path: 'packages/1' }],
    });
    expect(open).not.toHaveBeenCalled();
  });
});

it('refuses lessons and files that are too many together, and takes the most there may be', async () => {
  const most = MAX_LISTED_FILES / LESSONS - 2;
  const full = await more(numbered(most));
  await expect(checkPackages(full.files, course)).resolves.toHaveLength(1);
  const over = await more(numbered(most + 1));
  await expect(checkPackages(over.files, course)).rejects.toMatchObject({
    message: 'The packages have too many lessons and files for one course',
    details: [{ path: 'packages' }],
  });
});

it('refuses lists of files whose names are too long together', async () => {
  const letters = 700;
  const named = (count: number) =>
    more(numbered(count).map((name) => `${'n'.repeat(letters - name.length)}${name}`));
  const own = Buffer.byteLength('cmi5.xml') + Buffer.byteLength('index.html');
  const most = Math.floor((MAX_LISTED_BYTES / LESSONS - own) / letters);
  const full = await named(most);
  await expect(checkPackages(full.files, course)).resolves.toHaveLength(1);
  const over = await named(most + 1);
  await expect(checkPackages(over.files, course)).rejects.toThrow(/too many lessons and files/);
});
