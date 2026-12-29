import type { ChangedFacts, ShownChange } from '@open-lms/contracts';
import { FACT_LABELS } from './waiting-copy';

type Fact = keyof ChangedFacts;
type Page = NonNullable<ChangedFacts['page']>;

/** One side of one line: a text, a list of texts or a page. Null when there is nothing. */
export type FactValue =
  | { kind: 'text'; text: string }
  | { kind: 'list'; lines: readonly string[] }
  | { kind: 'page'; doc: Page }
  | null;

export interface FactRow {
  fact: Fact;
  label: string;
  before: FactValue;
  after: FactValue;
}

const ORDER = Object.keys(FACT_LABELS) as Fact[];

function valueOf(facts: ChangedFacts | null, fact: Fact): FactValue {
  const value = facts?.[fact];
  if (value === undefined || value === null || value === '') {
    return null;
  }
  if (Array.isArray(value)) {
    return value.length > 0 ? { kind: 'list', lines: value } : null;
  }
  return typeof value === 'object'
    ? { kind: 'page', doc: value }
    : { kind: 'text', text: String(value) };
}

const isIn = (facts: ChangedFacts | null, fact: Fact): boolean => facts?.[fact] !== undefined;

/** Every thing the change is about, each once, in one order for all kinds of change. */
export const factRows = ({ before, after }: ShownChange): FactRow[] =>
  ORDER.filter((fact) => isIn(before, fact) || isIn(after, fact)).map((fact) => ({
    fact,
    label: FACT_LABELS[fact],
    before: valueOf(before, fact),
    after: valueOf(after, fact),
  }));
