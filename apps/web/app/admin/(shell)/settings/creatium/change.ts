import 'server-only';
import {
  CreatiumCheckBody,
  CreatiumKeyBody,
  SeenTime,
  type CreatiumCheckResult,
  type CreatiumSettings,
} from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import type { ApiFailure } from '../../../../_api/admin-call';
import { checkCreatiumKey, removeCreatiumKey, saveCreatiumKey } from '../../../../_api/creatium';

export type CreatiumFailure =
  /** The key is not one of Creatium's. */
  | 'invalid'
  /** Signed out, or may no longer do this. */
  | 'refused'
  /** Something changed since the page was opened. */
  | 'stale'
  | 'failed';
export type CreatiumAnswer =
  | { kind: 'saved'; settings: CreatiumSettings }
  | { kind: 'checked'; result: CreatiumCheckResult['result'] }
  | { kind: CreatiumFailure };

const Input = z.discriminatedUnion('do', [
  z.strictObject({ do: z.literal('save'), body: CreatiumKeyBody }),
  z.strictObject({ do: z.literal('check'), body: CreatiumCheckBody }),
  z.strictObject({ do: z.literal('remove'), seenChangedAt: SeenTime }),
]);
export type CreatiumAction = z.input<typeof Input>;

const FAILURES: Readonly<Partial<Record<ApiFailure['kind'], CreatiumFailure>>> = {
  invalid: 'invalid',
  signed_out: 'refused',
  account: 'refused',
  forbidden: 'refused',
  not_found: 'stale',
  conflict: 'stale',
};
const failureOf = ({ kind }: ApiFailure): CreatiumAnswer => ({ kind: FAILURES[kind] ?? 'failed' });

/** Runs one action of the Creatium page. The input is read as untrusted. */
export async function runCreatium(raw: unknown): Promise<CreatiumAnswer> {
  const { data: input } = Input.safeParse(raw);
  if (!input) {
    return { kind: 'invalid' };
  }
  if (input.do === 'check') {
    const checked = await checkCreatiumKey(input.body);
    return checked.ok ? { kind: 'checked', result: checked.data.result } : failureOf(checked);
  }
  const saved = await (input.do === 'save'
    ? saveCreatiumKey(input.body)
    : removeCreatiumKey(input.seenChangedAt));
  if (!saved.ok) {
    return failureOf(saved);
  }
  revalidatePath('/admin/settings/creatium');
  return { kind: 'saved', settings: saved.data };
}
