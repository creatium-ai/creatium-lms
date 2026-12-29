import {
  keepParts,
  taken,
  type Clash as FormClash,
  type Part as FormPart,
} from '../../_form/keep-parts';
import { ACTIVITY_OPTIONS, siteOf } from '../../_form/link-shown';
import { ITEM_COPY } from '../copy';
import type { ItemValues } from '../item-form';

export type Clash = FormClash | { consentReset: true };
export type Kept = { values: ItemValues; clashes: Clash[] };
type Part = FormPart<ItemValues>;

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
    label: 'Skills it checks',
    fields: ['skillIds'],
    say: ({ skillIds }) => String(skillIds?.length ?? 0),
    isSame: (a, b) => (a.skillIds ?? []).join() === (b.skillIds ?? []).join(),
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
    const kept = keepParts(was, typed, now, [...TEXT, ...CONTENT]);
    if (kept.values.mayRecord && siteOf(typed.url) !== siteOf(now.url)) {
      return {
        values: { ...kept.values, mayRecord: false },
        clashes: [...kept.clashes, { consentReset: true }],
      };
    }
    return kept;
  }
  const text = keepParts(was, typed, now, TEXT);
  const link = keepKind(typed, text.values);
  return { values: link.values, clashes: [...text.clashes, ...link.clashes] };
}
