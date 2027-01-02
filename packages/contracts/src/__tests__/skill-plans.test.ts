import { describe, expect, it } from 'vitest';
import { MySkillPlanStep, SKILL_PLAN_LIMITS, SkillPlanStep } from '../index.js';

const target = { step: 'target', revision: 0, targetLevel: 4 };
const note = { step: 'note', revision: 2, note: 'Led two price talks' };

describe('a step in a skill plan', () => {
  it.each([
    ['a level above the scale', { ...target, targetLevel: 6 }],
    ['a level below it', { ...target, targetLevel: 0 }],
    ['no revision', { step: 'agree' }],
    ['a note with no words', { ...note, note: ' \n ' }],
    ['a note that is too long', { ...note, note: 'x'.repeat(SKILL_PLAN_LIMITS.note + 1) }],
    ['a level of the person', { ...target, level: 4 }],
    ['a step nobody knows', { step: 'finish', revision: 1 }],
  ])('refuses %s', (_what, body) => {
    expect(SkillPlanStep.safeParse(body).success).toBe(false);
    expect(MySkillPlanStep.safeParse(body).success).toBe(false);
  });

  it('keeps the lines of a note', () => {
    expect(SkillPlanStep.parse({ ...note, note: ' One\r\nTwo ' })).toEqual({
      ...note,
      note: 'One\nTwo',
    });
  });

  it('can be the end only for the person who reviews', () => {
    const end = { step: 'end', revision: 3 };
    expect(SkillPlanStep.safeParse(end).success).toBe(true);
    expect(MySkillPlanStep.safeParse(end).success).toBe(false);
  });
});
