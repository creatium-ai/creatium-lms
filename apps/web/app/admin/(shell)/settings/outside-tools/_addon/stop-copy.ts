import type { OutsideTool } from '../_state/tool';

export const PAUSE = {
  text: 'Nobody can open it, it can read nothing and send no scores, and it is told nothing. A learner who needs it for a course waits until you turn it back on. Its lessons, its scores and what you allowed stay here. What it already knows stays with its maker. Messages to it wait for three days at most.',
  confirm: 'Pause',
  done: 'The add-on is paused.',
} as const;
export const pauseTitle = (name: string): string => `Pause ${name}?`;

export const RESUME = {
  text: 'It opens again, and it gets what you allowed before. Messages that still wait are sent, unless you choose otherwise.',
  drop: 'Do not send the messages that still wait',
  confirm: 'Turn back on',
  done: 'The add-on is back on.',
} as const;
export const resumeTitle = (name: string): string => `Turn ${name} back on?`;

export const REMOVE_ADDON =
  'This removes its access, its webhooks with the messages that wait, and its addresses here. What learners finished and their scores stay here, and what it already knows stays with its maker. A tool that a course or the library still opens cannot be removed: pause it instead. To use it again, add its file again and give its maker the new addresses.';

type Stop = NonNullable<NonNullable<OutsideTool['addon']>['stopped']>;
/** In the row of an add-on that does nothing now. */
export const STOPPED: Readonly<Record<Stop, string>> = {
  paused: 'Paused: it does nothing until you turn it back on',
  not_listed: 'Stopped: your server no longer allows it',
};

/** Said above the list, as no admin has done it. Nothing when each is allowed. */
export function notListed(tools: readonly OutsideTool[]): string | null {
  const names = tools.flatMap(({ name, addon }) => (addon?.stopped === 'not_listed' ? name : []));
  return names.length === 0
    ? null
    : `Your server no longer allows ${names.join(', ')}. Nobody can open it, and it is told nothing. Ask whoever runs your server, or remove it.`;
}
