import type { OwnField, OwnValue } from '@open-lms/contracts';

// A day of the calendar, the same one wherever it is read.
const DAY = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

export const dayText = (day: string): string => DAY.format(new Date(day));

export interface OwnFact {
  id: string;
  name: string;
  text: string;
}

export interface OwnFacts {
  filled: OwnFact[];
  /** The names of the fields that hold nothing. */
  empty: string[];
}

/** A value in words. Undefined for a choice that was deleted a moment ago. */
export function ownText({ kind, options }: OwnField, value: OwnValue['value']): string | undefined {
  if (kind === 'choice') {
    return options.find(({ id }) => id === value)?.name;
  }
  return kind === 'date' ? dayText(String(value)) : String(value);
}

/** What a person has in the company's own fields, in the company's order. */
export function ownFacts(fields: readonly OwnField[], values: readonly OwnValue[]): OwnFacts {
  const facts: OwnFacts = { filled: [], empty: [] };
  for (const field of fields) {
    const { id, name } = field;
    const held = values.find((one) => one.id === id);
    const text = held && ownText(field, held.value);
    if (text === undefined) {
      facts.empty.push(name);
    } else {
      facts.filled.push({ id, name, text });
    }
  }
  return facts;
}
