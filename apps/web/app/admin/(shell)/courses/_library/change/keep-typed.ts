import { ACTIVITY_OPTIONS } from '../../_form/link-shown';
import { ITEM_COPY } from '../copy';
import type { ItemValues } from '../item-form';

/** A field both changed: the form keeps what was typed, and says what the other one saved. */
export interface Clash {
  label: string;
  theirs: string;
}

export interface Kept {
  values: ItemValues;
  clashes: Clash[];
}

/** Values that are one thing on the form, so they are taken from one of the two together. */
interface Part {
  label: string;
  fields: readonly (keyof ItemValues)[];
  say: (values: ItemValues) => string;
}

const words = (label: string, field: 'url' | 'targetId' | 'title' | 'description'): Part => ({
  label,
  fields: [field],
  say: (values) => values[field] || 'empty',
});

const yesNo = (isOn: boolean): string => (isOn ? 'yes' : 'no');

const TEXT: readonly Part[] = [
  words(ITEM_COPY.name, 'title'),
  words(ITEM_COPY.description, 'description'),
];

const CONTENT: readonly Part[] = [
  words(ITEM_COPY.url, 'url'),
  words(ITEM_COPY.targetId, 'targetId'),
  { label: 'File', fields: ['fileId'], say: () => 'another file' },
  {
    label: ITEM_COPY.length,
    fields: ['minutes', 'seconds'],
    say: ({ minutes, seconds }) => `${minutes || '0'}:${(seconds || '0').padStart(2, '0')}`,
  },
  {
    label: 'What is it?',
    fields: ['activity'],
    say: ({ activity }) => ACTIVITY_OPTIONS.find(({ value }) => value === activity)?.label ?? '',
  },
  {
    label: 'Shown inside the course page',
    fields: ['openIn'],
    say: ({ openIn }) => yesNo(openIn === 'frame'),
  },
  {
    label: 'Microphone and camera',
    fields: ['mayRecord'],
    say: ({ mayRecord }) => yesNo(mayRecord),
  },
];

const differs = (one: ItemValues, other: ItemValues, fields: Part['fields']): boolean =>
  fields.some((field) => one[field] !== other[field]);

const taken = (from: ItemValues, fields: Part['fields']): Partial<ItemValues> =>
  Object.fromEntries(fields.map((field) => [field, from[field]]));

function keepPart(was: ItemValues, typed: ItemValues, now: ItemValues, part: Part): Kept {
  const isTyped = differs(was, typed, part.fields);
  const isClash = isTyped && differs(was, now, part.fields) && differs(typed, now, part.fields);
  return {
    values: { ...now, ...(isTyped ? taken(typed, part.fields) : {}) },
    clashes: isClash ? [{ label: part.label, theirs: part.say(now) }] : [],
  };
}

const keepParts = (was: ItemValues, typed: ItemValues, now: ItemValues, parts: readonly Part[]) =>
  parts.reduce<Kept>(
    (kept, part) => {
      const next = keepPart(was, typed, kept.values, part);
      return { values: next.values, clashes: [...kept.clashes, ...next.clashes] };
    },
    { values: now, clashes: [] },
  );

/** The fields of one kind mean nothing on another, so the link is then kept as it was typed. */
function keepKind(typed: ItemValues, now: ItemValues): Kept {
  const fields = ['kind', ...CONTENT.flatMap((part) => part.fields)] as const;
  return {
    values: { ...now, ...taken(typed, fields) },
    clashes: [{ label: ITEM_COPY.url, theirs: now.url }],
  };
}

/** What was typed over `was`, put on the item as it is `now`. */
export function keepTyped(was: ItemValues, typed: ItemValues, now: ItemValues): Kept {
  if (was.kind === now.kind) {
    return keepParts(was, typed, now, [...TEXT, ...CONTENT]);
  }
  const text = keepParts(was, typed, now, TEXT);
  const link = keepKind(typed, text.values);
  return { values: link.values, clashes: [...text.clashes, ...link.clashes] };
}
