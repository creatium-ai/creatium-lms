import 'server-only';
import { redirect } from 'next/navigation';
import type { Me } from '../../_api/me';
import { coursePath } from '../_ui/routes';

const idOf = (value: unknown): string | undefined =>
  typeof value === 'string' ? value.toLowerCase() : undefined;

/**
 * Takes somebody who came from another LMS back to their course from any other page. The API
 * answers them nothing else, so this only spares them pages that could show nothing.
 */
export async function keepToCourse({ onlyCourse }: Me, props: unknown): Promise<void> {
  if (onlyCourse === undefined) {
    return;
  }
  const { params } = (props ?? {}) as { params?: Promise<{ courseId?: unknown }> };
  if (idOf((await params)?.courseId) !== onlyCourse) {
    redirect(coursePath(onlyCourse));
  }
}
