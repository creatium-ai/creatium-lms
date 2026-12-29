import type { McpTool, McpToolGroup } from '@open-lms/contracts';
import type { AdminIconName } from '../admin/_menu/menu';

/** `company`: all of them, for who decides about them. `own`: those the reader has. */
export type ToolGroupsView = 'company' | 'own';

interface ToolGroupWords {
  name: string;
  icon: AdminIconName;
  /** Whose roles have these tools. */
  who: string;
  line: Record<ToolGroupsView, string>;
}

const PEOPLE_WHO = 'Managers and admins';
const PEOPLE_LINE = {
  // Auditors stand here: beside the others they would not fit a phone.
  company: 'Team managers see their teams, company-wide managers and auditors see everyone.',
  own: 'Only the people you may see here',
} as const;

/** What the API's groups are called here. The names of their tools come from the API. */
export const TOOL_GROUPS: Readonly<Record<McpToolGroup, ToolGroupWords>> = {
  learning: {
    name: 'Own learning',
    icon: 'home',
    who: 'Learners and everyone',
    line: { company: 'Each person, about themselves', own: 'About yourself' },
  },
  courses: {
    name: 'Courses',
    icon: 'bookOpen',
    who: 'Creators and admins',
    line: {
      company: "All courses, including other authors' drafts. Publishing stays here.",
      own: "Read your organization's courses, including other authors' drafts. You publish them here.",
    },
  },
  people: { name: 'People and teams', icon: 'users', who: PEOPLE_WHO, line: PEOPLE_LINE },
  progress: {
    name: 'Progress and reports',
    icon: 'bars',
    who: PEOPLE_WHO,
    line: {
      ...PEOPLE_LINE,
      // Results name the person even while the group of people is off.
      company: `Shows each person's name or email. ${PEOPLE_LINE.company}`,
    },
  },
};

export const TOOL_GROUPS_TITLE: Record<ToolGroupsView, string> = {
  company: 'What Claude and ChatGPT can do',
  own: 'What Claude and ChatGPT can do for you',
};

/** A person's own page names only the assistants that are on for them. */
export const ownToolsTitle = (names: string): string => `What ${names} can do for you`;

/** In place of the groups when an admin has turned off each one this person's role opens. */
export const NO_GROUPS = 'Your company has turned off everything your role could use here.';

export const TOOL_DOES = {
  reads: { label: 'Reads', tone: 'info' },
  changes: { label: 'Changes', tone: 'warning' },
} as const satisfies Record<McpTool['does'], unknown>;

export const TOOL_OFF = 'Off';
export const countOf = ({ length }: { length: number }): string =>
  length === 1 ? '1 tool' : `${length} tools`;
