import type { DueDate } from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import { againNote, alreadyText, isRefused, otherDueText } from '../already-copy';

const NONE = { kind: 'none' } as const;
const JAN = { kind: 'fixed', at: '2999-01-12T23:59:59.000Z' } as const;
const MAY = { kind: 'fixed', at: '2999-05-12T23:59:59.000Z' } as const;
const DAYS = { kind: 'relative', days: 14 } as const;
const DETAILS =
  'open the Details tab and choose “Change due date” next to its name under “Assigned to”.';
const NOTHING = 'Assigning it again changes nothing.';

describe('that they have the course already', () => {
  it.each([
    ['inList', JAN, 'This group or team has this course already, due 12 Jan 2999.'],
    ['fromGroup', NONE, 'This group has this course already, without a due date.'],
    [
      'afterCourse',
      DAYS,
      'That course gives this one already, due 14 days after each person gets it.',
    ],
  ] as const)('is said where it is given: %s', (from, due, text) => {
    expect(alreadyText(due, from)).toBe(text);
  });
});

describe('what assigning it again would do', () => {
  it.each<[string, DueDate, DueDate | null, boolean, string]>([
    ['without a date', JAN, NONE, false, `${NOTHING} To change that date, ${DETAILS}`],
    ['without a date, as before', NONE, NONE, false, `${NOTHING} To set a due date, ${DETAILS}`],
    ['with the same date', JAN, { ...JAN, at: '2999-01-12T23:59:59Z' }, false, NOTHING],
    ['with the same number of days', DAYS, { ...DAYS }, false, NOTHING],
    ['while no date is filled in yet', JAN, null, false, `To change that date, ${DETAILS}`],
    [
      'with another date',
      JAN,
      MAY,
      true,
      `This group or team has this course already with another due date. To change that date, ${DETAILS}`,
    ],
    [
      'with days instead of a date',
      JAN,
      DAYS,
      true,
      `This group or team has this course already with another due date. To change that date, ${DETAILS}`,
    ],
    [
      'with a date where there is none',
      NONE,
      MAY,
      true,
      `This group or team has this course already without a due date. To set a due date, ${DETAILS}`,
    ],
  ])('%s', (_what, there, chosen, refused, text) => {
    expect(isRefused(there, chosen)).toBe(refused);
    expect(againNote({ there, chosen, from: 'inList' })).toBe(text);
  });

  it('has the words that the refusal of the save has', () => {
    const said = againNote({ there: JAN, chosen: MAY, from: 'afterCourse' });
    expect(otherDueText('afterCourse').toLowerCase()).toContain(said.toLowerCase());
  });
});
