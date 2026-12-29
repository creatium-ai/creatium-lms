import type { OwnDueDate } from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import { draftOf } from '../../_due/model';
import { endDraftOf, planDates, type Dates } from '../end-model';

const NOW = new Date('2027-01-01T12:00:00.000Z');
const JAN = '2027-01-14T23:59:59.000Z';
const FEB = '2027-02-14T23:59:59.000Z';
const on = (date: string) => ({ on: true, date });
const dueOn = (date: string) => ({ ...draftOf({ kind: 'none' }), on: true, date });

/** A form opened with these, and then filled in. */
function opened(dueAt: string | null, endsAt: string | null, changes: Partial<Dates> = {}) {
  const due = draftOf(dueAt === null ? { kind: 'none' } : { kind: 'fixed', at: dueAt });
  const before = { due, end: endDraftOf(endsAt) };
  const dueWas = dueAt === null ? { kind: 'none' } : ({ kind: 'fixed', at: dueAt } as const);
  return planDates(
    { ...before, ...changes },
    { ...before, dueWas: dueWas as OwnDueDate, endsAt },
    NOW,
  );
}

describe('what saving the two dates sends', () => {
  it('is nothing when neither was touched, even with a day that has passed', () => {
    const past = '2020-01-01T23:59:59.000Z';
    expect(opened(past, past)).toEqual({ kind: 'nothing' });
  });

  it('is only the end when only the end was touched, with what the form opened with', () => {
    expect(opened(JAN, null, { end: on('2027-02-14') })).toEqual({
      kind: 'send',
      body: { endsAt: FEB, endsAtWas: null },
    });
  });

  it('says no end as null, and repeats an end of another hour as it was', () => {
    const was = '2027-01-14T03:00:00.000Z';
    expect(opened(null, was, { end: { on: false, date: '2027-01-14' } })).toEqual({
      kind: 'send',
      body: { endsAt: null, endsAtWas: was },
    });
  });

  it('is only the due date when only that was touched', () => {
    expect(opened(null, FEB, { due: dueOn('2027-01-14') })).toEqual({
      kind: 'send',
      body: { due: { kind: 'fixed', at: JAN }, dueWas: { kind: 'none' } },
    });
  });

  it('marks a day that is missing or past', () => {
    expect(opened(null, null, { end: on('') })).toEqual({ kind: 'wrong', end: 'past' });
    expect(opened(null, null, { due: dueOn('2026-01-01') })).toEqual({
      kind: 'wrong',
      due: 'past',
    });
  });

  it('marks the field that was touched when the due date falls past the end', () => {
    expect(opened(FEB, null, { end: on('2027-01-14') })).toEqual({
      kind: 'wrong',
      end: 'before_due',
    });
    expect(opened(null, JAN, { due: dueOn('2027-02-14') })).toEqual({
      kind: 'wrong',
      due: 'after_end',
    });
  });

  it('sends the instant the form opened with beside a changed due date, as it was answered', () => {
    const noon = '2027-01-14T12:00:00.000Z';
    expect(opened(noon, null, { due: dueOn('2027-02-14'), end: on('2027-03-01') })).toMatchObject({
      kind: 'send',
      body: {
        due: { kind: 'fixed', at: FEB },
        dueWas: { kind: 'fixed', at: noon },
        endsAtWas: null,
      },
    });
  });

  it('takes a due date and an end on the same day', () => {
    const both = { due: dueOn('2027-01-14'), end: on('2027-01-14') };
    expect(opened(null, null, both)).toMatchObject({ kind: 'send' });
  });
});
