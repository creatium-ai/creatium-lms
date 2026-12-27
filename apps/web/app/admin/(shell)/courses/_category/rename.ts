import 'server-only';
import { RenameCategoryBody, type RenamedCategory } from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { loadCourseCategories, renameCourseCategory } from '../../../../_api/courses';
import { failureOf, type Failure } from '../_actions/outcome';
import { COURSES_PATH, OWN_PATH } from '../_list/list-state';
import { sameCategory } from './same-category';

export interface CategoryInUse {
  name: string;
  count: number;
}
export type Renamed = RenamedCategory;

export type RenameResult =
  | ({ kind: 'renamed' } & Renamed)
  | { kind: 'invalid' }
  /** Somebody took the name meanwhile. Nothing was changed. */
  | { kind: 'in_use'; inUse: CategoryInUse[] }
  | Failure;

const Input = z.strictObject({ from: z.string(), to: z.string(), merge: z.boolean().optional() });

/** With all the courses they have. The page has fewer: it leaves some courses out. */
export async function categoriesInUse(): Promise<CategoryInUse[] | null> {
  const found = await loadCourseCategories();
  return (
    found?.flatMap(({ category, count }) =>
      category === null ? [] : [{ name: category, count }],
    ) ?? null
  );
}

async function taken(name: string): Promise<RenameResult> {
  const inUse = await categoriesInUse();
  if (inUse === null) {
    return { kind: 'unreachable' };
  }
  // Without it in the list the page could not say what would become one.
  return inUse.some((one) => sameCategory(one.name, name))
    ? { kind: 'in_use', inUse }
    : { kind: 'conflict' };
}

function drawAnew(): void {
  revalidatePath(COURSES_PATH);
  revalidatePath(OWN_PATH);
}

/** For after a lost answer: the browser drops the lists it drew before the rename. */
export function redrawCategories(): void {
  drawAnew();
}

/** Gives a category another name on all its courses. Two become one only when `merge` says so. */
export async function renameCategory(input: unknown): Promise<RenameResult> {
  const given = Input.safeParse(input);
  if (!given.success) {
    return { kind: 'failed', requestId: null };
  }
  const body = RenameCategoryBody.safeParse(given.data);
  if (!body.success) {
    return { kind: 'invalid' };
  }
  const answer = await renameCourseCategory(body.data);
  if (answer.ok) {
    drawAnew();
    return { kind: 'renamed', ...answer.data };
  }
  if (answer.kind === 'conflict' && !answer.companyLimit) {
    return taken(body.data.to);
  }
  if (answer.kind === 'not_found') {
    drawAnew();
  }
  return answer.kind === 'invalid' ? { kind: 'invalid' } : failureOf(answer);
}
