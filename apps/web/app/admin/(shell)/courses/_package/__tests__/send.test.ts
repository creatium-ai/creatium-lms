// @vitest-environment node
import { expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../../../test/courses';
import { itemId } from '../../../../../../test/modules';
import { zipFile } from '../../../../../../test/zip';
import { putFile } from '../../_upload/put-file';
import { sendPackage } from '../send';

vi.mock('../../_upload/put-file', () => ({ putFile: vi.fn() }));

it.each([
  ['scorm', false, '&wasPublished=false'],
  ['cmi5', true, '&wasPublished=true'],
  ['scorm', undefined, ''],
] as const)(
  'sends the %s lesson and course publication state when known: %s',
  async (kind, wasPublished, suffix) => {
    const place = { kind: 'item', id: itemId(1) } as const;
    const file = zipFile([kind === 'scorm' ? 'imsmanifest.xml' : 'cmi5.xml']);
    vi.mocked(putFile).mockResolvedValue({ kind: 'lost' });
    await sendPackage(
      { courseId: COURSE_ID, kind, place, seen: null, wasPublished, file },
      vi.fn(),
      new AbortController().signal,
    );
    expect(vi.mocked(putFile).mock.lastCall?.[0].url).toBe(
      `/admin-api/courses/${COURSE_ID}/items/${place.id}/package/${kind}?seenPackage=none${suffix}`,
    );
    await sendPackage(
      { courseId: COURSE_ID, kind, seen: null, wasPublished, file },
      vi.fn(),
      new AbortController().signal,
    );
    expect(vi.mocked(putFile).mock.lastCall?.[0].url).toBe(
      `/admin-api/courses/${COURSE_ID}/package/${kind}?seenPackage=none${suffix}`,
    );
  },
);
