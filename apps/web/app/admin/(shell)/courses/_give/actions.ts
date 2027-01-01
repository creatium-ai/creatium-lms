'use server';

import type { Found } from '../../people/_pick/find';
import { findCourses, type CoursePick } from '../_actions/find-courses';
import { findEveryone, type Everyone } from './everyone';
import { countChoice, saveChoice, type Counted, type Saved } from './send';

// Server actions, so Next.js checks that a call comes from this site before it runs. The
// arguments are typed for the screens only: each is read again as untrusted input.
export async function findEveryoneAction(from: unknown): Promise<Everyone> {
  return findEveryone(from);
}

export async function findPublishedAction(
  text: unknown,
  after: unknown,
): Promise<Found<CoursePick>> {
  return findCourses(text, after, { published: true });
}

export async function countChoiceAction(choice: unknown): Promise<Counted> {
  return countChoice(choice);
}

export async function saveChoiceAction(choice: unknown): Promise<Saved> {
  return saveChoice(choice);
}
