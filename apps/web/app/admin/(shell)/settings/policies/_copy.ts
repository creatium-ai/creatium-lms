import {
  COMPANY_POLICY_LIMITS,
  type CompanyPolicySummary,
  type PolicyPeopleShown,
} from '@open-lms/contracts';
import type { DayText } from '../../../../_policies/copy';
import type { FileProblem } from '../../../_ui/useFileExport';

export const POLICIES_PATH = '/admin/settings/policies';
export const NEW_PATH = `${POLICIES_PATH}/new`;
export const policyPath = (id: string): string => `${POLICIES_PATH}/${id}`;

export const LEAD = 'What your company asks people to read, and to accept if you want.';
/** What could not be read, in the plural. */
export const ROWS = 'policies';
export const POLICIES = 'Policies';
export const ADD = 'Add a policy';
export const EMPTY = {
  title: 'No policies yet',
  body: 'Add one, such as a code of conduct. Nobody is asked for anything until you publish it.',
} as const;
export const FULL = `You can have up to ${COMPANY_POLICY_LIMITS.policies} policies at a time. Delete a draft or stop using one to add another.`;

/** Whether people are asked to accept it now. Not for a draft, or one to read only. */
export const isAsked = ({ version, mustAccept, stoppedAt }: CompanyPolicySummary): boolean =>
  version > 0 && mustAccept && stoppedAt === null;

export function stateText({ version, mustAccept, stoppedAt }: CompanyPolicySummary): string {
  if (stoppedAt !== null) {
    return 'No longer used';
  }
  if (version === 0) {
    return 'Draft';
  }
  return mustAccept ? 'Must be accepted' : 'To read only';
}

export function versionText(
  { version, publishedAt, stoppedAt }: CompanyPolicySummary,
  dayOf: DayText,
): string {
  if (stoppedAt !== null) {
    return `Version ${version}, used until ${dayOf(stoppedAt)}`;
  }
  return publishedAt === null
    ? 'Only admins see it'
    : `Version ${version}, published ${dayOf(publishedAt)}`;
}

export const countText = ({ accepted, people }: CompanyPolicySummary): string =>
  `${accepted} of ${people} accepted`;

export const FORM = {
  policy: 'Policy',
  title: 'Title',
  titleHint: 'Code of conduct',
  what: 'The policy is',
  kinds: [
    { value: 'page', label: 'Text' },
    { value: 'link', label: 'A link' },
  ],
  text: {
    label: 'Text',
    placeholder: 'Write or paste the policy here',
    hint: 'Paste from a document, an email or a web page. Bold, lists, tables and colors stay.',
  },
  opening: 'Opening the editor',
  notOpened: 'The editor did not open.',
  again: 'Try again',
  link: 'Link',
  linkHint: 'https://',
  linkNote: "A page of your own. It has to open for people who aren't signed in here.",
  mustAccept: {
    label: 'People must accept this',
    description: 'They read it after they sign in, and accept it before they go on.',
  },
  draft: 'Save draft',
  publish: 'Publish',
  save: 'Save',
  saving: 'Saving',
} as const;

export const WRONG = {
  title: 'Give it a title.',
  text: 'Write the policy.',
  tooLong: `Use up to ${COMPANY_POLICY_LIMITS.text.toLocaleString('en-US')} characters, or give a link.`,
  parts: 'This is too much for one policy. Make it shorter, or give a link.',
  link: 'Give a full address that starts with https://',
} as const;

export const ASK = {
  first: 'Publish this policy?',
  next: 'Publish a new version?',
  turnedOn: 'Ask people to accept this policy?',
  everyone: 'Everyone has to accept it before they go on, you too.',
  others: 'Everyone who has not accepted it yet has to do so before they go on, you too.',
  askThem: 'Ask people',
  reading: 'People can read it in their settings.',
  again: 'Who has to accept it?',
  choices: [
    { value: 'yes', label: 'Everyone, also people who accepted it before' },
    { value: 'no', label: 'Only people who have not accepted it yet' },
  ],
  cancel: 'Cancel',
} as const;

export const REMOVE = {
  button: 'Delete draft',
  title: 'Delete this draft?',
  message: 'It was never published, so nobody has seen it. You cannot get it back.',
} as const;

export const STOP = {
  button: 'Stop using',
  title: 'Stop using this policy?',
  message:
    'Nobody is asked to accept it any more, and it leaves their settings. Who accepted it is kept here. You cannot start using it again.',
} as const;

export const SAID = {
  draft: 'Your draft was saved.',
  saved: 'Saved.',
  stopped: 'This policy is no longer used.',
} as const;
export const publishedText = (version: number): string => `Version ${version} is published.`;

export const PEOPLE = {
  title: 'People',
  show: 'Show',
  all: 'All',
  yes: 'Accepted',
  no: 'Not yet',
  csv: 'Download CSV',
  pager: 'Pages of people',
  loading: 'Loading people',
  rows: 'people',
} as const;
export type Show = PolicyPeopleShown | 'all';
export const SHOWS: readonly { value: Show; label: string }[] = (['all', 'yes', 'no'] as const).map(
  (value) => ({ value, label: PEOPLE[value] }),
);

const NOBODY: Readonly<Record<Show, string>> = {
  all: 'There is nobody here yet.',
  yes: 'Nobody has accepted it yet.',
  no: 'Everyone has accepted it.',
};

export const peopleText = (total: number): string =>
  `${total.toLocaleString('en-US')} ${total === 1 ? 'person' : 'people'}`;

/** For a policy that asks nobody now: only those who accepted it are shown. */
export const acceptedBefore = ({ accepted }: CompanyPolicySummary): string =>
  accepted === 0
    ? 'Nobody is asked now.'
    : `${peopleText(accepted)} accepted it. Nobody is asked now.`;

export const nobodyText = (policy: CompanyPolicySummary, show: Show): string =>
  isAsked(policy)
    ? NOBODY[show]
    : 'Nobody here now has accepted it. The CSV also lists those who have left.';

export const acceptedOn = (at: string, version: number | null, dayOf: DayText): string =>
  `${dayOf(at)}, version ${version ?? 1}`;

export const FILE_PROBLEMS: Readonly<Record<FileProblem, string>> = {
  too_broad: 'There are too many people for one file.',
  refused: 'You are not allowed to download this list.',
  gone: 'This policy is no longer there.',
  failed: 'We could not make the file. Try again.',
};

export const GONE = {
  title: 'This policy is not here',
  body: 'It may have been part of another company.',
  back: 'Back to policies',
} as const;
