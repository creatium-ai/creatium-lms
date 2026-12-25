import 'server-only';
import { MailSettingsBody, type MailSettings, type MailTestResult } from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import type { ApiFailure } from '../../../../../_api/admin-call';
import { mayBeDone } from '../../../../../_api/may-be-done';
import { removeMailSettings, saveMailSettings, sendTestMail } from '../../../../../_api/mail';
import { lost } from './lost';

const Input = z.discriminatedUnion('do', [
  z.strictObject({ do: z.enum(['save', 'test']), body: MailSettingsBody }),
  z.strictObject({ do: z.literal('remove') }),
]);
export type MailAction = z.input<typeof Input>;
export type MailField = Exclude<keyof MailSettingsBody, 'secure'>;
export type MailFailure =
  | { kind: 'invalid'; fields: MailField[] }
  | { kind: 'refused' | 'too_many' | 'server' | 'install_key' | 'remove_first' | 'failed' }
  /** No clear answer came, so it may or may not have been saved, or the test sent. */
  | { kind: 'unreachable' | 'test_unreachable' };
export type MailAnswer =
  | MailFailure
  | { kind: 'saved'; settings: MailSettings }
  | { kind: 'tested'; result: MailTestResult['result'] };

const FIELDS: readonly MailField[] = [
  'host',
  'port',
  'username',
  'password',
  'fromName',
  'fromAddress',
];
const invalid = (paths: readonly string[]): MailFailure => ({
  kind: 'invalid',
  fields: FIELDS.filter((field) => paths.includes(`body.${field}`)),
});

function conflict(paths: readonly string[] = []): MailFailure {
  if (paths.includes('CONNECTOR_SECRETS_KEY')) {
    return { kind: 'install_key' };
  }
  return { kind: paths.includes('server') ? 'server' : 'failed' };
}

type Failed = ApiFailure | { kind: 'too_many' };

function failureOf(failure: Failed, what: MailAction['do']): MailFailure {
  if (failure.kind !== 'too_many' && mayBeDone(failure)) {
    return lost(what);
  }
  switch (failure.kind) {
    case 'invalid':
      return invalid(failure.paths);
    case 'signed_out':
    case 'account':
    case 'forbidden':
      return { kind: 'refused' };
    case 'too_many':
      return { kind: 'too_many' };
    case 'conflict':
      return conflict(failure.paths);
    default:
      return { kind: 'failed' };
  }
}

/** Accept only the form fields. The API checks access again for each operation. */
export async function runMailAction(raw: unknown): Promise<MailAnswer> {
  const input = Input.safeParse(raw);
  if (!input.success) {
    return invalid(input.error.issues.map(({ path }) => path.join('.')));
  }
  const { data } = input;
  if (data.do === 'test') {
    const answer = await sendTestMail(data.body);
    return answer.ok ? { kind: 'tested', result: answer.data.result } : failureOf(answer, data.do);
  }
  const saved = data.do === 'save' ? await saveMailSettings(data.body) : await removeMailSettings();
  if (!saved.ok) {
    return failureOf(saved, data.do);
  }
  revalidatePath('/admin/settings/email');
  revalidatePath('/admin/people');
  return { kind: 'saved', settings: saved.data };
}
