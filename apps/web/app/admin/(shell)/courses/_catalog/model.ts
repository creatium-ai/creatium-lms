import type { CatalogEdit, CatalogSettings, JoinCodeRule } from '@open-lms/contracts';
import { dueOf, NO_DUE } from '../_due/model';

/** What the card holds while someone changes it. */
export interface Draft {
  on: boolean;
  byCode: boolean;
  listed: boolean;
  ends: boolean;
  /** "2027-01-14", as a date field gives it. */
  lastDay: string;
}

const DATE_LENGTH = 10;

export function draftOf({ enabled, code }: CatalogSettings): Draft {
  return {
    on: enabled || code !== undefined,
    byCode: code !== undefined,
    listed: code?.listed ?? true,
    ends: Boolean(code?.until),
    lastDay: code?.until?.slice(0, DATE_LENGTH) ?? '',
  };
}

type Rule = Pick<CatalogEdit, 'enabled' | 'code'>;

const ruleOf = ({ enabled, code }: CatalogSettings): Rule =>
  code ? { enabled, code: { until: code.until, listed: code.listed } } : { enabled };

/** The end of the last day, null for none, and undefined while the field holds no day to come. */
function untilOf(draft: Draft, saved?: JoinCodeRule): string | null | undefined {
  if (!draft.ends) {
    return null;
  }
  // A day that was there before may be over, and the rest can change all the same.
  if (saved?.until?.startsWith(draft.lastDay) && draft.lastDay !== '') {
    return saved.until;
  }
  const day = dueOf({ ...NO_DUE, on: true, date: draft.lastDay });
  return day?.kind === 'fixed' ? day.at : undefined;
}

/** What to keep, or null while the last day is not one. */
function wanted(draft: Draft, saved: CatalogSettings): Rule | null {
  if (!draft.on || !draft.byCode) {
    return { enabled: draft.on };
  }
  const until = untilOf(draft, saved.code);
  return until === undefined ? null : { enabled: false, code: { until, listed: draft.listed } };
}

const same = (one: unknown, other: unknown): boolean =>
  JSON.stringify(one) === JSON.stringify(other);

export const sameSettings = (one: CatalogSettings, other: CatalogSettings): boolean =>
  same(ruleOf(one), ruleOf(other)) && one.code?.text === other.code?.text;

export const isEdited = (draft: Draft, saved: CatalogSettings): boolean =>
  !same(wanted(draft, saved), ruleOf(saved));

/** What to send, or null while the last day is not one that can be kept. */
export function editOf(draft: Draft, saved: CatalogSettings): CatalogEdit | null {
  const next = wanted(draft, saved);
  const { enabled: was, code: codeWas } = ruleOf(saved);
  return next && { ...next, was, ...(codeWas && { codeWas }) };
}

export const isOver = (until: string | null): boolean =>
  until !== null && Date.parse(until) <= Date.now();
