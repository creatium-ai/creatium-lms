import type { McpToolGroup } from '@open-lms/contracts';
import { namesOf } from './assistants.data';
import type { ToolGroupsView } from './tool-groups.data';

interface CardWords {
  title: (assistants: Parameters<typeof namesOf>[0]) => string;
  lead: string;
}

export const CARD_WORDS: Readonly<Record<ToolGroupsView, CardWords>> = {
  company: {
    title: (assistants) => `Connect ${namesOf(assistants)}`,
    lead: 'One link for everyone. Each person gets the tools their role allows.',
  },
  own: { title: () => 'Connect once', lead: 'It can see and do only what you may here.' },
};

// The first one there is wins: what only some people can ask comes before what everyone can.
const EXAMPLES: readonly (readonly [McpToolGroup, string])[] = [
  ['progress', 'Who is late in my team?'],
  ['people', 'Who is in my team?'],
  ['courses', 'Which of my courses are still drafts?'],
];
const FOR_EVERYONE = 'Which of my courses are unfinished?';

/** Something to ask that the tools at hand can answer. */
export const askWith = (groups: readonly { id: McpToolGroup }[] = []): string =>
  EXAMPLES.find(([id]) => groups.some((group) => group.id === id))?.[1] ?? FOR_EVERYONE;
