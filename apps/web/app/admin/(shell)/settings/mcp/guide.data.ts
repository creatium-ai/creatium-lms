import type { McpGroupSetting } from '@open-lms/contracts';
import { askWith } from '../../../../_mcp/connect-card.data';
import { TOOL_GROUPS } from '../../../../_mcp/tool-groups.data';

/** The two sides of the guide, and the way from each to the other. */
export const VIEWS = {
  how: {
    title: 'How connecting works',
    summary: 'Set up once. Then each person connects.',
    note: 'Each person gets only what their role allows. Nothing is published without them.',
    other: 'who',
    toOther: 'Who connects where',
  },
  who: {
    title: 'Who connects where',
    summary: 'One link for everyone.',
    note: 'In the profile menu they choose “Connect Claude or ChatGPT”.',
    other: 'how',
    toOther: 'How it works',
  },
} as const;
export type GuideView = keyof typeof VIEWS;

type Groups = readonly McpGroupSetting[];

export interface GuideProps {
  /** The groups of tools with their switch. Left out by an older API. */
  groups?: Groups;
}

/** What nobody can ask about yet, whatever their role allows. Null when that is nothing. */
export function offText(groups: Groups = []): string | null {
  const names = groups.filter(({ on }) => !on).map(({ id }) => TOOL_GROUPS[id].name);
  const them = names.length === 1 ? 'it' : 'them';
  return names.length > 0 ? `Off until you turn ${them} on: ${names.join(', ')}.` : null;
}

/** Null while every group is off: no question would get an answer. */
function exampleFor(groups?: Groups): string | null {
  const usable = groups?.filter(({ on }) => on);
  return usable?.length === 0 ? null : `“${askWith(usable)}”`;
}

export interface GuideStep {
  title: string;
  detail?: string;
  /** Lists the client IDs under the step that needs them. */
  clientIds?: boolean;
  /** What depends on the groups of tools that are on. */
  says?: (groups?: Groups) => string | null;
}

interface GuidePart {
  key: 'admin' | 'person';
  title: string;
  steps: readonly GuideStep[];
}

export const PARTS: readonly GuidePart[] = [
  {
    key: 'admin',
    title: 'What you do',
    steps: [
      { title: 'Register Claude and ChatGPT', detail: 'Your server team does this once.' },
      { title: 'Turn on access', detail: 'Assistants, then each one.', says: offText },
      {
        title: 'Add the LMS for everyone',
        detail: 'Optional. People start at step 3.',
      },
      { title: 'Stop it any time', detail: 'Turn off an assistant or a group of tools.' },
    ],
  },
  {
    key: 'person',
    title: 'What each person does',
    steps: [
      { title: 'Copy the link', detail: 'Profile menu, or from you.' },
      {
        title: 'Add it in Claude or ChatGPT',
        detail: 'As a custom connector. If asked, enter this client ID and no secret:',
        clientIds: true,
      },
      { title: 'Sign in and allow access', detail: 'With their own LMS account.' },
      { title: 'Ask for something', says: exampleFor },
    ],
  },
];

interface GuideRole {
  key: 'admins' | 'staff' | 'auditors';
  who: string;
  where: string;
  asks: string;
}

export const WHO_COLUMNS = { who: 'Who', where: 'Where', asks: 'Can ask about' };
export const ROLES: readonly GuideRole[] = [
  {
    key: 'admins',
    who: 'Admins',
    where: 'Profile menu, or Settings\u00a0›\u00a0Claude and ChatGPT',
    asks: 'Courses, people, teams and reports',
  },
  {
    key: 'staff',
    who: 'Managers and creators',
    where: 'Profile menu in the admin area',
    asks: 'Their teams or\u00a0everyone, or\u00a0all courses',
  },
  {
    key: 'auditors',
    who: 'Auditors',
    where: 'Profile menu in the admin area',
    asks: 'Everyone, and all reports',
  },
];
