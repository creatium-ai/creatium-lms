import { afterEach, describe, expect, it, vi } from 'vitest';
import { courseXml } from '../../cmi5/__tests__/cmi5-world.js';
import { manifest12 } from '../../scorm/package/__tests__/packages.js';
import { checkPackages } from '../check-packages.js';
import { MAX_KEPT_BYTES } from '../limits.js';
import { type Content, courseOf, filesOf, LESSONS } from './one-package.js';

const TOO_LARGE = 'The manifests of its packages are too large together';
const SCORM: Content = { kind: 'scorm', package: 'packages/1', launch: 'index.html' };
const CMI5: Content = { kind: 'cmi5', package: 'packages/1' };
/** More than its part of the room, for each of the lessons that share a package. */
const LONG = 'x'.repeat(MAX_KEPT_BYTES / LESSONS);

afterEach(() => vi.restoreAllMocks());

describe('what the lessons of a course file keep', () => {
  it.each([
    ['the title of a SCORM lesson', SCORM, manifest12().replace('Fire safety basics', LONG)],
    [
      'the title of a SCORM course whose lesson has none',
      SCORM,
      manifest12().replace('Fire safety basics', '').replace('Fire safety', LONG),
    ],
    ['the title of a cmi5 course', CMI5, courseXml().replace('Ladder safety', LONG)],
  ])('is refused for %s before there are copies of it', async (_what, content, manifest) => {
    const copied = vi.spyOn(globalThis, 'structuredClone');
    const name = content.kind === 'cmi5' ? 'cmi5.xml' : 'imsmanifest.xml';
    const { files } = await filesOf(name, manifest);
    await expect(checkPackages(files, courseOf(content))).rejects.toThrow(TOO_LARGE);
    expect(copied).not.toHaveBeenCalled();
  });

  it('is counted over all packages, not for each', async () => {
    const xml = manifest12().replace('Fire safety basics', LONG);
    const { files } = await filesOf('imsmanifest.xml', xml, { count: 2 });
    const lessons = Array.from({ length: LESSONS }, (_, at) => ({
      ...SCORM,
      package: `packages/${(at % 2) + 1}`,
    }));
    await expect(checkPackages(files, courseOf(...lessons.slice(2)))).resolves.toHaveLength(2);
    await expect(checkPackages(files, courseOf(...lessons))).rejects.toThrow(TOO_LARGE);
  });
});
