import 'server-only';
import {
  AiProviderBody,
  AiProviderId,
  SeenTime,
  type AiCheckResult,
  type AiProviderSettings,
} from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import type { ApiFailure, ApiResult } from '../../../../../_api/admin-call';
import {
  checkAiProvider,
  chooseAiProvider,
  fetchAiProviders,
  removeAiProvider,
  saveAiProvider,
} from '../../../../../_api/ai-provider';
import { mayBeDone } from '../../../../../_api/may-be-done';
import { lost } from './lost';

const AI_PATH = '/admin/settings/ai';

export type AiField = 'key' | 'model' | 'endpoint';
export type AiFieldFeedback = {
  key?: 'too_short' | 'too_long';
  model?: 'required' | 'too_long';
};
export type AiProviderFailure =
  /** The fields to put right. */
  | { kind: 'invalid'; fields: AiField[]; feedback?: AiFieldFeedback }
  /** The provider refused the key that was to be saved, so nothing was. */
  | { kind: 'key_refused' }
  /** Signed out, or may no longer do this. */
  | { kind: 'refused' }
  /** Something changed since the page was opened. */
  | { kind: 'stale' }
  /** No clear answer came, so it may or may not have been saved. */
  | { kind: 'unreachable' }
  /** The key was not checked: that was asked too often in the last minute. */
  | { kind: 'too_many' }
  | { kind: 'failed' };
/** What a change of the key meanwhile stops. */
export type Stopped = 'save' | 'check' | 'remove';
export type AiProviderAnswer =
  | { kind: 'saved'; settings: AiProviderSettings }
  | { kind: 'checked'; result: AiCheckResult['result'] }
  /** The key was changed since the page read it, so nothing was done. `settings` is as it is now. */
  | { kind: 'moved'; what: Stopped; settings: AiProviderSettings }
  | AiProviderFailure;

const Input = z.discriminatedUnion('do', [
  z.strictObject({ do: z.literal('save'), provider: AiProviderId, body: AiProviderBody }),
  z.strictObject({ do: z.literal('check'), provider: AiProviderId, body: AiProviderBody }),
  z.strictObject({ do: z.literal('use'), provider: AiProviderId }),
  z.strictObject({ do: z.literal('remove'), provider: AiProviderId, seenChangedAt: SeenTime }),
]);
export type AiProviderAction = z.input<typeof Input>;
type Check = Extract<z.output<typeof Input>, { do: 'check' }>;
type Change = Exclude<z.output<typeof Input>, Check>;

const FIELDS: readonly AiField[] = ['key', 'model', 'endpoint'];
const fieldsIn = (paths: readonly string[]): AiField[] =>
  FIELDS.filter((field) => paths.includes(`body.${field}`));

// The model format in AiProviderBody allows at most 128 characters.
const MODEL_LIMIT = 128;
const ModelInput = z.object({ body: z.object({ model: z.string().trim() }) });

function modelFeedback(raw: unknown): AiFieldFeedback['model'] {
  const name = ModelInput.safeParse(raw).data?.body.model;
  if (name === '') {
    return 'required';
  }
  return name !== undefined && name.length > MODEL_LIMIT ? 'too_long' : undefined;
}

function localFeedback(issues: readonly z.core.$ZodIssue[], raw: unknown): AiFieldFeedback {
  const key = issues.find(({ path }) => path.join('.') === 'body.key');
  const model = issues.some(({ path }) => path.join('.') === 'body.model')
    ? modelFeedback(raw)
    : undefined;
  const feedback: AiFieldFeedback = {};
  if (key?.code === 'too_small') {
    feedback.key = 'too_short';
  }
  if (key?.code === 'too_big') {
    feedback.key = 'too_long';
  }
  if (model) {
    feedback.model = model;
  }
  return feedback;
}

function failureOf(failure: ApiFailure, what: AiProviderAction['do']): AiProviderFailure {
  if (mayBeDone(failure)) {
    return lost(what);
  }
  switch (failure.kind) {
    case 'invalid':
      return { kind: 'invalid', fields: fieldsIn(failure.paths) };
    case 'signed_out':
    case 'account':
    case 'forbidden':
      return { kind: 'refused' };
    case 'not_found':
    case 'conflict':
      return { kind: 'stale' };
    default:
      return { kind: 'failed' };
  }
}

function change(input: Change): Promise<ApiResult<AiProviderSettings>> {
  if (input.do === 'save') {
    return saveAiProvider(input.provider, input.body);
  }
  return input.do === 'use'
    ? chooseAiProvider(input.provider)
    : removeAiProvider(input.provider, input.seenChangedAt);
}

/** Why it was not done. For a key that was changed meanwhile, with the settings as they are now. */
async function whyNot(
  failure: ApiFailure,
  what: AiProviderAction['do'],
): Promise<AiProviderAnswer> {
  const isMoved = failure.kind === 'conflict' && failure.paths?.includes('seenChangedAt');
  if (!isMoved || what === 'use') {
    return failureOf(failure, what);
  }
  const now = await fetchAiProviders();
  return now.ok ? { kind: 'moved', what, settings: now.data } : { kind: 'stale' };
}

/**
 * The settings when the key that was to be removed is gone already: it was, but the answer to that
 * was lost, or somebody else did it. "Not found" alone can mean something else.
 */
async function withoutKey({ provider }: Change): Promise<AiProviderSettings | null> {
  const now = await fetchAiProviders();
  const isGone = now.ok && now.data.providers.some((one) => one.provider === provider && !one.key);
  return isGone ? now.data : null;
}

/** Makes the change. A key that is removed twice is removed. */
async function changed(input: Change): Promise<ApiResult<AiProviderSettings>> {
  const made = await change(input);
  if (made.ok || made.kind !== 'not_found' || input.do !== 'remove') {
    return made;
  }
  const data = await withoutKey(input);
  return data ? { ok: true, data } : made;
}

/**
 * Whether the provider refuses the key that is about to be saved. Only a plain no counts: a provider
 * that is out of reach, or an account at its limit, may be fine later.
 */
async function isRefused(input: Change): Promise<boolean> {
  if (input.do !== 'save' || input.body.key === undefined) {
    return false;
  }
  const checked = await checkAiProvider(input.provider, input.body);
  return checked.ok && checked.data.result === 'key_refused';
}

async function check({ provider, body }: Check): Promise<AiProviderAnswer> {
  const checked = await checkAiProvider(provider, body);
  if (checked.ok) {
    return { kind: 'checked', result: checked.data.result };
  }
  return checked.kind === 'too_many' ? { kind: 'too_many' } : whyNot(checked, 'check');
}

/** Runs one action of the AI provider section. The input is read as untrusted. */
export async function runAiProvider(raw: unknown): Promise<AiProviderAnswer> {
  const input = Input.safeParse(raw);
  if (!input.success) {
    const { issues } = input.error;
    const feedback = localFeedback(issues, raw);
    return {
      kind: 'invalid',
      fields: fieldsIn(issues.map(({ path }) => path.join('.'))),
      ...(feedback.key || feedback.model ? { feedback } : {}),
    };
  }
  const { data } = input;
  if (data.do === 'check') {
    return check(data);
  }
  if (await isRefused(data)) {
    return { kind: 'key_refused' };
  }
  const saved = await changed(data);
  if (!saved.ok) {
    return whyNot(saved, data.do);
  }
  revalidatePath(AI_PATH);
  return { kind: 'saved', settings: saved.data };
}
