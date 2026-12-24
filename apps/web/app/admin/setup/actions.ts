'use server';

import { CompleteSetup, type Setup } from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import type { ApiFailure } from '../../_api/admin-call';
import { loadMe } from '../../_api/me';
import { addSample } from '../../_api/courses';
import { fetchSetup, putSetup } from '../../_api/setup';
import { COURSES_PATH } from '../(shell)/courses/_list/list-state';
import { invitePeople, type SendResult } from '../(shell)/people/_actions/invites';
import { ADMIN_HOME, entryByKey } from '../_menu/menu';

const GENERAL_PATH = entryByKey('general').path;

export type SaveProblem = 'name' | 'conflict' | 'refused' | 'failed';
export type SaveResult = { kind: 'saved'; setup: Setup } | { kind: SaveProblem };

function problemOf(failure: ApiFailure): { kind: SaveProblem } {
  switch (failure.kind) {
    case 'conflict':
      return { kind: 'conflict' };
    case 'invalid':
      return { kind: failure.paths.includes('body.name') ? 'name' : 'failed' };
    case 'account':
    case 'signed_out':
    case 'forbidden':
      return { kind: 'refused' };
    default:
      return { kind: 'failed' };
  }
}

/** The signed-in organisation may have changed in another tab since the page was opened. */
async function maySetUp(organisationId: string): Promise<boolean> {
  const user = await loadMe();
  return (
    user.kind === 'ok' &&
    user.me.organisationId === organisationId &&
    user.me.permissions.includes('platform.manage')
  );
}

/** Saves the name, and marks setup as done unless `finish` is false. */
export async function saveSetup(organisationId: string, input: unknown): Promise<SaveResult> {
  const parsed = CompleteSetup.safeParse(input);
  if (!parsed.success) {
    const name = parsed.error.issues.some(({ path }) => path[0] === 'name');
    return { kind: name ? 'name' : 'failed' };
  }
  if (!(await maySetUp(organisationId))) {
    return { kind: 'refused' };
  }
  const result = await putSetup(parsed.data);
  if (!result.ok) {
    return problemOf(result);
  }
  if (parsed.data.finish !== false && !result.data.completedAt) {
    return { kind: 'failed' };
  }
  revalidatePath('/admin/setup');
  revalidatePath(GENERAL_PATH);
  revalidatePath(ADMIN_HOME);
  return { kind: 'saved', setup: result.data };
}

const TRIES = 2;

/**
 * Marks setup as done with the name it has now, so an older page cannot undo a newer one. Someone
 * else saving at the same moment is no reason to ask the person anything: it is read again.
 */
export async function finishSetup(organisationId: string): Promise<SaveResult> {
  if (!(await maySetUp(organisationId))) {
    return { kind: 'refused' };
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
    result = await saveSetup(organisationId, { name, version });
    if (result.kind !== 'conflict') {
      return result;
    }
  }
  return result;
}

export type SampleResult = { kind: 'added'; course: string } | { kind: 'refused' | 'failed' };

/** Adds the sample, and answers the id of the course to open first. Asking again adds nothing. */
export async function addSampleAction(organisationId: string): Promise<SampleResult> {
  if (!(await maySetUp(organisationId))) {
    return { kind: 'refused' };
  }
  const course = await addSample();
  if (!course.ok) {
    return { kind: 'failed' };
  }
  revalidatePath(COURSES_PATH);
  return { kind: 'added', course: course.data.id };
}

export type TeamResult = SendResult | { kind: 'other_company' };

/** Invites into the company the page was opened for, and into no other. */
export async function inviteTeamAction(
  organisationId: string,
  input: unknown,
): Promise<TeamResult> {
  return (await maySetUp(organisationId)) ? invitePeople(input) : { kind: 'other_company' };
}
