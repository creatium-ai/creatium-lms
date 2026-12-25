import 'server-only';
import { COMPANY_HEADERS } from '@open-lms/contracts';
import { readMyCourse } from '../_api/learning';
import type { Me } from '../_api/me';
import { readMyLms } from '../_api/my-lms';
import { askingAs } from './enter';
import { openLmsPath } from './paths';

const MOST = 10;

/**
 * Where a course, or an item in it, opens that the open LMS does not have, but another one of the
 * person's own does.
 * Null for any other course, whether it exists or not: only their own LMSs are asked, each as
 * themselves, and only one that would show them the course counts.
 */
export async function courseElsewhere(
  { manyLms }: Me,
  courseId: string,
  itemId?: string,
): Promise<string | null> {
  const mine = manyLms ? await readMyLms() : null;
  if (!mine?.ok) {
    return null;
  }
  const others = mine.data.items.filter(({ open, slug }) => !open && slug).slice(0, MOST);
  const answers = await Promise.all(
    others.map(async ({ id }) =>
      readMyCourse(
        courseId,
        await askingAs({ [COMPANY_HEADERS.open]: id, [COMPANY_HEADERS.page]: id }),
      ),
    ),
  );
  const address = others[answers.findIndex(({ ok }) => ok)]?.slug;
  return address
    ? openLmsPath({ address, course: courseId, ...(itemId ? { item: itemId } : {}) })
    : null;
}
