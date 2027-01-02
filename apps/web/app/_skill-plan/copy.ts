import type { SkillPlan, SkillPlanEntry, SkillPlanSummary } from '@open-lms/contracts';
import type { Side } from './model';

export const PLAN = {
  none: 'No plan yet. Choose the level to reach.',
  level: 'Target level',
  levelPlaceholder: 'Choose a level',
  why: 'Note (optional)',
  whyPlaceholder: 'Why this level',
  note: 'Note',
  send: 'Save',
  sending: 'Saving…',
  cancel: 'Cancel',
  change: 'Change target',
  addNote: 'Add a note',
  end: 'End plan',
  close: 'Close',
  history: 'History',
  more: 'Only the newest are shown.',
  failed: 'We couldn’t confirm the change. Try again.',
  changed: 'This plan changed in the meantime. Look at it again before you save.',
} as const;

export const NOTE_PLACEHOLDER: Readonly<Record<Side, string>> = {
  learner: 'What you did to get closer',
  reviewer: 'What went well, and what comes next',
};

const WAITS_FOR: Readonly<Record<Side, string>> = {
  learner: 'Waiting for the learner to agree',
  reviewer: 'Waiting for the reviewer to agree',
};

/** Where a plan stands, for whoever looks at it. Null: somebody who only reads it. */
export function stateText({ state, offeredBy }: SkillPlanSummary, side: Side | null): string {
  if (state === 'offered') {
    const other = offeredBy === 'learner' ? 'reviewer' : 'learner';
    return other === side ? 'Waiting for you to agree' : WAITS_FOR[other];
  }
  return state === 'agreed' ? 'Agreed' : 'Ended';
}

const levelText = (level: number | null): string =>
  level === null ? 'level not measured yet' : `level ${level} now`;

export const planText = (plan: SkillPlanSummary, side: Side | null): string =>
  `Target level ${plan.targetLevel}, ${levelText(plan.level)} • ${stateText(plan, side)}`;

export const agreeText = ({ targetLevel }: Pick<SkillPlan, 'targetLevel'>): string =>
  `Agree to level ${targetLevel}`;

const DID: Readonly<Record<SkillPlanEntry['step'], (level: number) => string>> = {
  target: (level) => `suggested level ${level}`,
  agree: (level) => `agreed to level ${level}`,
  note: () => 'added a note',
  end: () => 'ended the plan',
};

const WHO: Readonly<Record<Side, string>> = { learner: 'The learner', reviewer: 'The reviewer' };

export function entryText({ by, name, step, targetLevel }: SkillPlanEntry, side: Side): string {
  // A person can have several reviewers, so only the learner is sure to be the same one.
  const who = by === 'learner' && side === 'learner' ? 'You' : (name ?? WHO[by]);
  return `${who} ${DID[step](targetLevel)}`;
}

/** What was known on the day of a note. */
export function evidenceText({ level, courses }: SkillPlanEntry): string {
  const then = level === null ? 'Level not measured yet' : `Level ${level} then`;
  return courses.length === 0 ? then : `${then} • Finished: ${courses.join(', ')}`;
}
