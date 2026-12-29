import {
  AI_PROVIDER_NAMES,
  type AiCheckResult,
  type AiProviderId,
  type AiProviderSettings,
  type AiProviderState,
  type SavedAiKey,
} from '@open-lms/contracts';
import { UNSURE_MESSAGE } from '../../../../_ui/state-copy';
import type { AiField, AiFieldFeedback, AiProviderFailure, Stopped } from './change';

export const TITLE = 'AI provider';
export const FACT = 'AI features use your own account at one of these providers.';
export const CARD_TITLE = 'Provider and key';
export const PICK = 'Provider';
export const UNREADABLE_LIST = 'The AI provider settings could not be read. Reload to try again.';

type NotReady = Exclude<AiProviderSettings['status'], 'ready'>;

/** Whom to ask before a key can be saved. The names of the settings are in docs/ai-provider.md. */
export const NOT_READY: Readonly<Record<NotReady, string>> = {
  no_install_key:
    'This server can’t encrypt the keys you save here yet. Whoever runs your server can set that up. Until then nothing can be saved.',
  bad_install_key:
    'This server can’t encrypt the keys you save here, because something in its setup is wrong. Whoever runs your server can find the reason in its log. Until then nothing can be saved.',
  internal_only:
    'This install is internal only, so no AI provider is called. Whoever runs your server can change that. Until then nothing can be saved.',
};

export const nameOf = (provider: AiProviderId): string => AI_PROVIDER_NAMES[provider];

export const savedText = ({ lastFour }: SavedAiKey): string => `Saved, ends in ${lastFour}`;

/** The line under a provider's name in the list. */
export function stateText({ provider, key }: AiProviderState, inUse: AiProviderId | null): string {
  if (!key) {
    return 'No key';
  }
  return provider === inUse ? `In use. ${savedText(key)}` : savedText(key);
}

/** After "Changed" and the day. */
export const changedByText = ({ changedBy }: SavedAiKey): string =>
  `by ${changedBy ?? 'someone no longer listed'}`;

export const LOST_KEY = 'This key can no longer be read. Replace it to use this provider.';

export const FIELD_ERRORS: Readonly<Record<AiField, string>> = {
  key: 'Paste the whole key, with no spaces. A new endpoint needs its key again.',
  model: 'Give the model as the provider writes it, with no spaces.',
  endpoint: 'Give an https address that ends in openai.azure.com or cognitiveservices.azure.com.',
};

const KEY_LENGTH_ERRORS: Record<NonNullable<AiFieldFeedback['key']>, string> = {
  too_short: 'Use at least 12 characters for the API key.',
  too_long: 'Use at most 1,000 characters for the API key.',
};

export function fieldError(
  field: AiField,
  provider: AiProviderId,
  feedback?: AiFieldFeedback,
): string {
  if (field === 'key' && feedback?.key) {
    return KEY_LENGTH_ERRORS[feedback.key];
  }
  if (field === 'model' && feedback?.model) {
    const name = provider === 'azure_openai' ? 'deployment name' : 'model name';
    return feedback.model === 'required'
      ? `Enter a ${name}.`
      : `Use at most 128 characters for the ${name}.`;
  }
  return FIELD_ERRORS[field];
}

export const CHECKED: Readonly<Record<AiCheckResult['result'], string>> = {
  ok: 'The key works with this model.',
  key_refused: 'The provider refused this key. Check that it is whole and still active.',
  no_model_access: 'This key cannot use this model, or there is no such model.',
  limit_reached: 'The account has reached a limit or has no credit left. Check it at the provider.',
  not_accepted: 'The provider did not accept this model for writing text. Try another one.',
  unreachable: 'The provider did not answer. Check that the server can reach it, then try again.',
};

const FAILED = 'That did not work. Reload to see what is saved now.';
export const FAILURES: Readonly<Record<AiProviderFailure['kind'], string>> = {
  invalid: 'Check the fields marked above.',
  key_refused:
    'The provider refused this key, so it was not saved. Check that it is whole and still active.',
  refused: 'You were signed out, or may no longer change this.',
  stale: 'Something changed since you opened this page. Reload to see it.',
  unreachable: UNSURE_MESSAGE,
  too_many: 'That is a lot of checks in a short time. Wait a minute, then try again.',
  failed: FAILED,
};

const STOPPED: Readonly<Record<Stopped, string>> = {
  save: 'Nothing was saved. You now see what is saved: press Save to use what you typed instead.',
  check: 'Nothing was checked. You now see what is saved: check again if you still want to.',
  remove: 'It was not removed. You now see what is saved.',
};
/** Who changed it is not known: a save whose answer was lost changes the key too. */
export const movedText = (what: Stopped): string =>
  `What is saved here was changed after you opened this page. It may have been you, if an answer was lost. ${STOPPED[what]}`;

export const removeCopy = (provider: AiProviderId, isInUse: boolean) => ({
  title: `Remove the ${nameOf(provider)} key?`,
  message: isInUse
    ? 'AI features stop until you choose another provider. The key still works at the provider, so delete it there too.'
    : 'The key still works at the provider, so delete it there too.',
});
