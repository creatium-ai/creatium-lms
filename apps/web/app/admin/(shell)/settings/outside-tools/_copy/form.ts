import type { LtiField, LtiRoster } from '@open-lms/contracts';
import type { KeyKind, PlainField } from '../_state/form';

export const ADD = {
  title: 'Add an outside tool',
  lead: 'Copy these from the tool. After that you get our addresses to enter there.',
  submit: 'Add tool',
  busy: 'Adding',
} as const;
export const EDIT = {
  title: 'Edit the tool',
  lead: 'Our addresses stay the same.',
  submit: 'Save',
  busy: 'Saving',
} as const;

const ADDRESS_ERROR = 'Enter the full address, starting with https://';

interface FieldCopy {
  label: string;
  hint: string;
  /** What goes in the empty box looks like this. */
  placeholder: string;
  error: string;
}
export const ADDRESS_TOO_LONG = 'This address is too long. Use one of up to 2,048 characters.';

export const FIELDS: Readonly<Record<PlainField, FieldCopy>> = {
  name: {
    label: 'Name',
    hint: 'Course authors choose the tool by this name.',
    placeholder: 'Practice lab',
    error: 'Enter a name of at most 200 characters.',
  },
  loginUrl: {
    label: 'Login address',
    hint: 'Tools also call it the OIDC login or initiate login URL.',
    placeholder: 'https://tool.example.org/login',
    error: ADDRESS_ERROR,
  },
  deepLinkUrl: {
    label: 'Content picker address (optional)',
    hint: 'Enter the Deep Linking URL if this tool lets authors choose content. Leave it blank to turn the picker off.',
    placeholder: 'https://tool.example.org/choose',
    error: ADDRESS_ERROR,
  },
  targetLinkUri: {
    label: 'Launch address',
    hint: 'Where a course opens the tool. Also called the target link URI.',
    placeholder: 'https://tool.example.org/launch',
    error: ADDRESS_ERROR,
  },
  redirectUris: {
    label: 'Redirect addresses',
    hint: 'One on each line, exactly as the tool gives them. Leave empty if it is only the launch address.',
    placeholder: 'https://tool.example.org/redirect',
    error: 'Enter up to 10 full addresses, each on its own line and starting with https://',
  },
  keyUrl: {
    label: 'Key address',
    hint: 'Also called the public JWKS or keyset URL.',
    placeholder: 'https://tool.example.org/keys',
    error: ADDRESS_ERROR,
  },
  keyText: {
    label: 'Public key',
    hint: 'It starts with BEGIN PUBLIC KEY, or it is a JWK. Never paste a private key.',
    placeholder: '-----BEGIN PUBLIC KEY-----',
    error:
      'This is not a public key we can use. Paste an RSA key of 2048 bits or more, or an EC key (P-256 or P-384), and never a private key.',
  },
};

export const REGISTER_AGAIN =
  'This tool was removed. Choose Add tool to register it again with these details.';

/** Said of a tool that an earlier try had added, before anything is saved over it. */
export const movedText = (differs: string, isOtherTicks: boolean, isOtherKey: boolean): string =>
  [
    'This tool was added before and is not as in your form, so nothing was saved.',
    'The form shows what is there now, with what you typed.',
    ...(differs ? [`Not as in your form: ${differs}.`] : []),
    ...(isOtherKey
      ? ['The pasted key cannot be compared with the saved key or does not match it.']
      : []),
    ...(isOtherTicks
      ? ['The ticks for personal data are as they are now, not as you made them.']
      : []),
    'Look it over and save again.',
  ].join(' ');

export const KEEP_KEY =
  'A key is saved, and is not shown again. Paste a new one only to replace it.';

export const FROM_FILE = 'Its addresses and its key come from the file of its maker.';

export const KEY_KIND = 'The key of the tool';
export const KEY_KINDS: readonly { value: KeyKind; label: string; description: string }[] = [
  {
    value: 'jwks_url',
    label: 'From an address',
    description: 'Best: the tool can change its key without you.',
  },
  { value: 'public_key', label: 'Pasted here', description: 'When the tool has no key address.' },
];

export const PRIVACY = {
  title: 'What this tool may know about the learner',
  always:
    'It always gets a random ID for each learner, which no other tool gets, and the name of the course. Tick only what it needs: what is ticked leaves your LMS and goes to whoever runs the tool.',
  later: 'If you untick something later, the tool keeps what it already has.',
} as const;
export const ALLOWED: readonly { field: LtiField; label: string; description: string }[] = [
  { field: 'name', label: 'Name', description: 'The full name of each learner who opens it.' },
  {
    field: 'email',
    label: 'Email address',
    description: 'With it the tool can write to the learner.',
  },
  { field: 'roles', label: 'Role', description: 'That this person is a learner.' },
];

export const ROSTER = {
  label: 'Read who is in a course',
  description:
    'The names of everyone in a course that uses this tool, also of people who never opened it.',
  emails: 'Email addresses too',
  emailsDescription: 'With them the tool can write to everyone in the course.',
} as const;
/** The same choice, as what somebody else saved. */
export const ROSTER_SAID: Readonly<Record<LtiRoster, string>> = {
  off: 'not allowed',
  names: 'names only',
  emails: 'names and email addresses',
};
