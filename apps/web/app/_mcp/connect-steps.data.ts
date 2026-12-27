import type { McpProvider } from '@open-lms/contracts';
import { namesOf } from './assistants.data';

/** What the steps say of this company and of the page they stand on. */
export interface ConnectFacts {
  url: string;
  /** Those that are on here. */
  assistants: readonly McpProvider[];
  /** Something to ask for, in a person's own words. */
  example: string;
}

export interface ConnectStep {
  title: string;
  detail: (facts: ConnectFacts) => string;
  /** What the step has to copy. */
  copy?: { value: (facts: ConnectFacts) => string; button: string; failed: string };
}

/** The button that copies the link, wherever the link stands. */
export const LINK_TO_COPY = {
  button: 'Copy link',
  failed: 'Select the link and copy it manually.',
} as const;

const ADD_LINK: ConnectStep = {
  title: 'Copy the link',
  detail: ({ assistants }) =>
    `Add it once under custom connectors in your ${namesOf(assistants.toReversed())} account.`,
};

/** The whole way, for a page that has nothing else to say about it. */
export const CONNECT_STEPS: readonly ConnectStep[] = [
  { ...ADD_LINK, copy: { value: ({ url }) => url, ...LINK_TO_COPY } },
  {
    title: 'Sign in with your own account',
    detail: () => 'It can do only what you may do here.',
  },
  {
    title: 'Ask for a change',
    detail: () => 'For example:',
    copy: {
      value: ({ example }) => example,
      button: 'Copy',
      failed: 'Select the text and copy it manually.',
    },
  },
];

/** The same in few words, under a link that has its own button. */
export const CARD_STEPS: readonly ConnectStep[] = [
  ADD_LINK,
  { title: 'Sign in', detail: () => 'With your own account.' },
];
export const CARD_ASK: ConnectStep = { title: 'Ask', detail: ({ example }) => `“${example}”` };
