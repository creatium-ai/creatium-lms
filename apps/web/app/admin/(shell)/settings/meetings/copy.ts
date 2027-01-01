import type { MeetingCheckResult, MeetingServerSettings } from '@open-lms/contracts';
import type { MeetingsFailure, MeetingsField } from './change';

export const TITLE = 'Online meetings';
export const FACT =
  'Connect your own BigBlueButton server, so a classroom session can have its own meeting room.';
export const CARD_TITLE = 'BigBlueButton server';
export const ABOUT =
  'People join by name. Their email is never sent to the server, and meetings are not recorded.';
export const UNREADABLE = 'The meeting settings could not be read. Reload to try again.';
export const LOST_SECRET = 'The saved secret can no longer be read. Enter it again.';

export const ADDRESS = {
  label: 'Server address',
  placeholder: 'https://meet.example.com/bigbluebutton',
  hint: 'Whoever runs the server gets both lines with bbb-conf --secret.',
} as const;
export const SECRET = {
  label: 'Secret',
  again: 'New secret',
  placeholder: 'Paste the secret',
  hint: 'It is encrypted, and never shown again.',
} as const;
export const FIELD_ERRORS: Readonly<Record<MeetingsField, string>> = {
  address: 'Give the whole address, starting with https://',
  secret: 'Paste the secret of this server, with no spaces.',
};

type NotReady = Exclude<MeetingServerSettings['status'], 'ready'>;

/** Whom to ask before a server can be saved. The settings are in docs/online-meetings.md. */
export const NOT_READY: Readonly<Record<NotReady, string>> = {
  no_install_key:
    'This server can’t encrypt the secret you save here yet. Whoever runs your server can set that up. Until then nothing can be saved.',
  bad_install_key:
    'Something in this server’s setup is wrong, so a secret can’t be saved here. Whoever runs your server can find the reason in its log.',
  internal_only:
    'This install is internal only, so no meeting server is called. Whoever runs your server can change that. Until then nothing can be saved.',
};

export const CHECKED: Readonly<Record<MeetingCheckResult['result'], string>> = {
  ok: 'The connection works.',
  secret_refused: 'The server answered, but it does not accept this secret.',
  unreachable: 'No usable answer from this address. Check it, then try again.',
};

export const INVALID = 'Check the field marked above.';
export const FAILURES: Readonly<Record<MeetingsFailure, string>> = {
  refused: 'You were signed out, or may no longer change this.',
  stale: 'Something changed since you opened this page. Reload to see it.',
  failed: 'That did not work. Reload to see what is saved now.',
};

export const REMOVE = {
  title: 'Remove the meeting server?',
  message:
    'Dates in the meeting room stay, but nobody can join them until a server is connected again.',
};
