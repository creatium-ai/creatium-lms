import 'server-only';
import {
  type MeetingCheckResult,
  MeetingServerBody,
  type MeetingServerSettings,
  SeenTime,
} from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import type { ApiFailure } from '../../../../_api/admin-call';
import {
  checkMeetingServer,
  removeMeetingServer,
  saveMeetingServer,
} from '../../../../_api/meeting-server';

export type MeetingsFailure =
  /** Signed out, or may no longer do this. */
  | 'refused'
  /** Something changed since the page was opened. */
  | 'stale'
  | 'failed';
const FIELDS = ['address', 'secret'] as const;
export type MeetingsField = (typeof FIELDS)[number];
export type MeetingsAnswer =
  | { kind: 'saved'; settings: MeetingServerSettings }
  | { kind: 'checked'; result: MeetingCheckResult['result'] }
  | { kind: 'invalid'; fields: MeetingsField[] }
  | { kind: MeetingsFailure };

const Input = z.discriminatedUnion('do', [
  z.strictObject({ do: z.literal('save'), body: MeetingServerBody }),
  z.strictObject({ do: z.literal('check'), body: MeetingServerBody }),
  z.strictObject({ do: z.literal('remove'), seenChangedAt: SeenTime }),
]);
export type MeetingsAction = z.input<typeof Input>;

const invalid = (paths: readonly string[]): MeetingsAnswer => ({
  kind: 'invalid',
  fields: FIELDS.filter((field) => paths.includes(`body.${field}`)),
});

const FAILURES: Readonly<Partial<Record<ApiFailure['kind'], MeetingsFailure>>> = {
  signed_out: 'refused',
  account: 'refused',
  forbidden: 'refused',
  not_found: 'stale',
  conflict: 'stale',
};
const failureOf = (failure: ApiFailure): MeetingsAnswer =>
  failure.kind === 'invalid'
    ? invalid(failure.paths)
    : { kind: FAILURES[failure.kind] ?? 'failed' };

/** Runs one action of the Online meetings page. The input is read as untrusted. */
export async function runMeetings(raw: unknown): Promise<MeetingsAnswer> {
  const { data: input, error } = Input.safeParse(raw);
  if (!input) {
    return invalid(error.issues.map(({ path }) => path.join('.')));
  }
  if (input.do === 'check') {
    const checked = await checkMeetingServer(input.body);
    return checked.ok ? { kind: 'checked', result: checked.data.result } : failureOf(checked);
  }
  const saved = await (input.do === 'save'
    ? saveMeetingServer(input.body)
    : removeMeetingServer(input.seenChangedAt));
  if (!saved.ok) {
    return failureOf(saved);
  }
  revalidatePath('/admin/settings/meetings');
  return { kind: 'saved', settings: saved.data };
}
