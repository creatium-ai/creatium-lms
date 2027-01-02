import type { CreatiumCheckResult, CreatiumSettings } from '@open-lms/contracts';
import type { CreatiumFailure } from './change';

export const TITLE = 'Creatium';
export const FACT = 'Connect your company’s Creatium account, which makes courses with AI.';
export const BY_CHAT =
  'If Create drafts is on in Settings, MCP, people who manage courses can ask an assistant for a course. It spends this account’s tokens, and Creatium puts each lesson at a link that anyone who has it can open, before anyone checks it here. For spoken practice, these lessons may ask learners to use their microphone.';
export const CARD_TITLE = 'Connection';
export const HINT =
  'From your Creatium account. It is encrypted, and never shown again. It starts with sk_live_ or ck_live_.';
export const UNREADABLE = 'The Creatium settings could not be read. Reload to try again.';
export const LOST_KEY = 'This key can no longer be read. Replace it to use Creatium.';
export const SAVED_KEY_CHECK_FAILED =
  'The saved key could not be checked. Reload to see its current status.';
export const KEY_ERROR =
  'Paste the whole Creatium key, with no spaces. It starts with sk_live_ or ck_live_.';

type NotReady = Exclude<CreatiumSettings['status'], 'ready'>;

/** Whom to ask before a key can be saved. The names of the settings are in docs/creatium.md. */
export const NOT_READY: Readonly<Record<NotReady, string>> = {
  no_install_key:
    'This server can’t encrypt the key you save here yet. Whoever runs your server can set that up. Until then nothing can be saved.',
  bad_install_key:
    'Something in this server’s setup is wrong, so a key can’t be saved here. Whoever runs your server can find the reason in its log.',
  internal_only:
    'This install is internal only, so Creatium is not called. Whoever runs your server can change that. Until then nothing can be saved.',
};

export const CHECKED: Readonly<Record<CreatiumCheckResult['result'], string>> = {
  ok: 'The key works.',
  key_refused:
    'Creatium refused this key. Check that it is whole and still active, and that your plan includes API access.',
  no_access: 'Creatium knows this key, but its account may not be used this way.',
  limit_reached:
    'The Creatium account is out of tokens or has reached a limit. Look at the account, or wait a minute and try again.',
  unreachable:
    'No usable answer from Creatium. Check that the server can reach it at the right address, then try again.',
};

export const FAILURES: Readonly<Record<CreatiumFailure, string>> = {
  invalid: 'Check the field marked above.',
  refused: 'You were signed out, or may no longer change this.',
  stale: 'Something changed since you opened this page. Reload to see it.',
  failed: 'That did not work. Reload to see what is saved now.',
};

export const REMOVE = {
  title: 'Remove the Creatium key?',
  message: 'The key still works at Creatium, so delete it there too.',
};
