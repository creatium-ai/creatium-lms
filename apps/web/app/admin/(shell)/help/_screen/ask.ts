import 'server-only';
import { SupportRequestBody } from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import { askSupport } from '../../../../_api/support';
import { HELP_PATH } from '../../../_menu/settings-entries';
import { toRow, type RequestRow } from './view';

export type AskField = keyof SupportRequestBody;
export type AskFailure =
  { kind: 'invalid'; fields: AskField[] } | { kind: 'refused' | 'too_many' | 'no_mail' | 'failed' };
export type AskAnswer =
  | AskFailure
  | { kind: 'saved'; request: RequestRow; /** Set when no email went out. */ writeTo?: string };

const FIELDS: readonly AskField[] = ['subject', 'message'];
const invalid = (paths: readonly string[]): AskFailure => ({
  kind: 'invalid',
  fields: FIELDS.filter((field) => paths.includes(`body.${field}`)),
});

type Refused = Extract<Awaited<ReturnType<typeof askSupport>>, { ok: false }>;

function failureOf(failure: Refused): AskFailure {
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
      return { kind: 'no_mail' };
    default:
      return { kind: 'failed' };
  }
}

/** Accept only the two fields. The API checks access again. */
export async function runAsk(raw: unknown): Promise<AskAnswer> {
  const input = SupportRequestBody.safeParse(raw);
  if (!input.success) {
    return invalid(input.error.issues.map(({ path }) => `body.${path.join('.')}`));
  }
  const answer = await askSupport(input.data);
  if (!answer.ok) {
    return failureOf(answer);
  }
  revalidatePath(HELP_PATH);
  const { request, writeTo } = answer.data;
  return { kind: 'saved', request: toRow(request), ...(writeTo && { writeTo }) };
}
