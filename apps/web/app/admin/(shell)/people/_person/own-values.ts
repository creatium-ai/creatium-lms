import {
  OWN_VALUE_LIMITS,
  OwnValueChanges,
  oneSpelling,
  type OwnField,
  type OwnValue,
} from '@open-lms/contracts';

type Kind = OwnField['kind'];

const NUMBER = new RegExp(
  String.raw`^-?\d{1,${OWN_VALUE_LIMITS.digits.before}}(\.\d{1,${OWN_VALUE_LIMITS.digits.after}})?$`,
);
// The years the API keeps.
const DAY = /^[1-9]\d{3}-\d\d-\d\d$/;

export const HALF_A_DATE = 'Enter the whole date, or clear it.';
/** What to say at a field whose value cannot be stored. */
export const OWN_VALUE_COPY: Readonly<Record<Kind, string>> = {
  text: `Use up to ${OWN_VALUE_LIMITS.text} characters, and only ones that can be seen.`,
  number: `Enter a number, such as 1250 or 37.5: up to ${OWN_VALUE_LIMITS.digits.before} digits, and ${OWN_VALUE_LIMITS.digits.after} after the point.`,
  date: HALF_A_DATE,
  choice: 'Choose one of the list.',
};

/** What was typed, as a save stores it: so what comes to the same is no change. */
export function asStored(kind: Kind, typed: string): string {
  const text = kind === 'text' ? oneSpelling(typed) : typed.trim();
  return kind === 'number' && NUMBER.test(text) ? String(Number(text)) : text;
}

/** The value to send for a text of the form. An empty one takes the value away. */
export const valueOf = (kind: Kind, text: string): OwnValue['value'] | null => {
  if (text === '') {
    return null;
  }
  return kind === 'number' ? Number(text) : text;
};

/** Whether a field can hold it, before it is sent. */
export function canHold({ id, kind }: Pick<OwnField, 'id' | 'kind'>, text: string): boolean {
  if (text === '') {
    return true;
  }
  if (kind === 'number') {
    return NUMBER.test(text);
  }
  return kind === 'date'
    ? DAY.test(text)
    : OwnValueChanges.safeParse([{ id, value: text }]).success;
}
