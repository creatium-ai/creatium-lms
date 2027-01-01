import 'server-only';
import { CoverPhoto, LinkCompletionRule, OutlineLayout } from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { coursePath } from '../_course/model';
import { FORM_KINDS } from '../_form/course-form';
import { COURSES_PATH } from '../_list/list-state';
import type { SaveResult } from './change';

export const Text = z.string().max(20_000);
// A server action can be called with anything, so what arrives is read like any other input.
export const Values = z.strictObject({
  title: Text,
  description: Text,
  objectives: Text,
  category: Text,
  coverPhoto: CoverPhoto.or(z.literal('')),
  url: Text,
  kind: z.enum(FORM_KINDS),
  completionRule: LinkCompletionRule,
  minutes: Text,
  seconds: Text,
  percent: Text,
  inOrder: z.boolean().optional(),
  outlineLayout: OutlineLayout.optional(),
});
export const BROKEN = { kind: 'failed', requestId: null } as const;

export function done(id: string, updatedAt?: string): SaveResult {
  revalidatePath(COURSES_PATH);
  revalidatePath(coursePath(id));
  return { kind: 'saved', id, updatedAt };
}
