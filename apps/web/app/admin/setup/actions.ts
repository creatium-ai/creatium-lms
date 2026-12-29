'use server';

import { CompleteSetup, CourseParams, type Setup } from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import type { ApiFailure } from '../../_api/admin-call';
import { mayBeDone } from '../../_api/may-be-done';
import { loadMe } from '../../_api/me';
import { addSample, fetchCourse } from '../../_api/courses';
import { fetchSetup, putSetup } from '../../_api/setup';
import { abilitiesOf } from '../(shell)/courses/_course/abilities';
import { loadCountsOf } from '../(shell)/courses/_course/draft-counts';
import { COURSES_PATH } from '../(shell)/courses/_list/list-state';
import { invitePeople, type SendResult } from '../(shell)/people/_actions/invites';
import { ADMIN_HOME, entryByKey } from '../_menu/menu';

const GENERAL_PATH = entryByKey('general').path;

export type SaveProblem =
  | 'name'
  | 'conflict'
  | 'company_changed'
  | 'refused'
  /** No clear answer came, so it may or may not have been saved. */
  | 'unreachable'
  | 'failed';
export type SaveResult = { kind: 'saved'; setup: Setup } | { kind: SaveProblem };

function problemOf(failure: ApiFailure): { kind: SaveProblem } {
  switch (failure.kind) {
    case 'conflict':
      return { kind: 'conflict' };
    case 'invalid':
      return { kind: failure.paths.includes('body.name') ? 'name' : 'failed' };
    case 'account':
      return { kind: failure.state === 'company_changed' ? 'company_changed' : 'refused' };
    case 'signed_out':
    case 'forbidden':
      return { kind: 'refused' };
    default:
      return { kind: 'failed' };
  }
}

/** The signed-in organisation may have changed in another tab since the page was opened. */
async function whyNot(organisationId: string): Promise<'company_changed' | 'refused' | null> {
  const user = await loadMe();
  const other = user.kind === 'ok' && user.me.organisationId !== organisationId;
  if (other || user.kind === 'company_changed') {
    return 'company_changed';
  }
  return user.kind === 'ok' && user.me.permissions.includes('platform.manage') ? null : 'refused';
}

/**
 * A rename whose answer was lost is refused when it is sent again: the name it replaces is gone.
 * When the name is the one that was sent, there is nothing left to save.
 */
async function renamedBefore({ name, finish }: CompleteSetup): Promise<Setup | null> {
  const now = finish === false ? await fetchSetup() : null;
  return now?.ok && now.data.name === name ? now.data : null;
}

function saved(setup: Setup): SaveResult {
  revalidatePath('/admin/setup');
  revalidatePath(GENERAL_PATH);
  revalidatePath(ADMIN_HOME);
  return { kind: 'saved', setup };
}

/** Saves the name, and marks setup as done unless `finish` is false. */
export async function saveSetup(organisationId: string, input: unknown): Promise<SaveResult> {
  const parsed = CompleteSetup.safeParse(input);
  if (!parsed.success) {
    const name = parsed.error.issues.some(({ path }) => path[0] === 'name');
    return { kind: name ? 'name' : 'failed' };
  }
  const why = await whyNot(organisationId);
  if (why) {
    return { kind: why };
  }
  const result = await putSetup(parsed.data);
  if (!result.ok) {
    const before = result.kind === 'conflict' ? await renamedBefore(parsed.data) : null;
    if (before) {
      return saved(before);
    }
    return mayBeDone(result) ? { kind: 'unreachable' } : problemOf(result);
  }
  if (parsed.data.finish !== false && !result.data.completedAt) {
    return { kind: 'failed' };
  }
  return saved(result.data);
}

const TRIES = 2;

/**
 * Marks setup as done with the name it has now, so an older page cannot undo a newer one. Someone
 * else saving at the same moment is no reason to ask the person anything: it is read again.
 */
export async function finishSetup(organisationId: string): Promise<SaveResult> {
  const why = await whyNot(organisationId);
  if (why) {
    return { kind: why };
  }
  let result: SaveResult = { kind: 'failed' };
  for (let tries = 0; tries < TRIES; tries += 1) {
    const now = await fetchSetup();
    if (!now.ok) {
      return problemOf(now);
    }
    if (now.data.completedAt) {
      return { kind: 'saved', setup: now.data };
    }
    const { name, version } = now.data;
    result = await saveSetup(organisationId, { name, previousName: name, version });
    if (result.kind !== 'conflict') {
      return result;
    }
  }
  return result;
}

export type SampleResult =
  { kind: 'added'; course: string } | { kind: 'refused' | 'unreachable' | 'failed' };

/** Adds the sample, and answers the id of the course to open first. Asking again adds nothing. */
export async function addSampleAction(organisationId: string): Promise<SampleResult> {
  if (await whyNot(organisationId)) {
    return { kind: 'refused' };
  }
  const course = await addSample();
  if (!course.ok) {
    return { kind: mayBeDone(course) ? 'unreachable' : 'failed' };
  }
  revalidatePath(COURSES_PATH);
  return { kind: 'added', course: course.data.id };
}

/** A course that nobody has: one to enroll people in, or a draft that has to be published first. */
export type Unassigned = 'live' | 'draft';

const mayHandOut = async (): Promise<boolean> => {
  const user = await loadMe();
  const can = abilitiesOf(user.kind === 'ok' ? user.me.permissions : []);
  return can.enrol && can.readProgress && can.manageCourses;
};

/** Null when someone has the course, when this person cannot give it to people, or when it is not known. */
export async function unassignedAction(
  organisationId: string,
  id: unknown,
): Promise<Unassigned | null> {
  const asked = CourseParams.safeParse({ courseId: id });
  if (!asked.success || (await whyNot(organisationId)) || !(await mayHandOut())) {
    return null;
  }
  const course = await fetchCourse(asked.data.courseId);
  const counts = course.ok ? await loadCountsOf(course.data) : null;
  if (!course.ok || counts?.learners !== 0) {
    return null;
  }
  return course.data.published ? 'live' : 'draft';
}

export type TeamResult = SendResult | { kind: 'other_company' };

/** Invites into the company the page was opened for, and into no other. */
export async function inviteTeamAction(
  organisationId: string,
  input: unknown,
): Promise<TeamResult> {
  return (await whyNot(organisationId)) ? { kind: 'other_company' } : invitePeople(input);
}
