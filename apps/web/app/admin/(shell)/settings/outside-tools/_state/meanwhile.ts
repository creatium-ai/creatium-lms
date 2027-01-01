import { isChanged, keepParts, type Part } from '../../../courses/_form/keep-parts';
import type { Theirs } from '../../../../_form/save-seen';
import * as C from '../_copy/form';
import { LISTS } from '../_copy/meanwhile';
import { withMyTicks } from './allowed';
import { fitsLines, readCustom } from './custom';
import { linesOf, valuesOf, type ToolValues } from './form';
import type { OutsideTool } from './tool';
import type { LtiField } from '@open-lms/contracts';

const inWords = (lines: readonly string[]): string => lines.join(', ') || LISTS.empty;

const plain = (field: 'name' | 'loginUrl' | 'targetLinkUri' | 'deepLinkUrl'): Part<ToolValues> => ({
  label: C.FIELDS[field].label,
  fields: [field],
  say: (values) => values[field],
});

function sameRedirects(one: ToolValues, other: ToolValues): boolean {
  const left = linesOf(one.redirectUris).sort();
  const right = linesOf(other.redirectUris).sort();
  return left.length === right.length && left.every((address, index) => address === right[index]);
}

const sortedCustom = ({ custom }: ToolValues): string => {
  const read = readCustom(custom);
  return read.ok ? JSON.stringify(Object.entries(read.custom).sort()) : custom;
};

const PARTS: readonly Part<ToolValues>[] = [
  plain('name'),
  plain('loginUrl'),
  plain('targetLinkUri'),
  { ...plain('deepLinkUrl'), say: (values) => values.deepLinkUrl || LISTS.empty },
  {
    label: LISTS.redirectUris,
    fields: ['redirectUris'],
    say: (values) => inWords(linesOf(values.redirectUris)),
    isSame: sameRedirects,
  },
  {
    label: C.KEY_KIND,
    fields: ['keyKind', 'keyUrl', 'keyText'],
    say: (values) => values.keyUrl || LISTS.pasted,
  },
  {
    label: LISTS.custom,
    fields: ['custom'],
    say: (values) => inWords(linesOf(values.custom)),
    isSame: (one, other) => sortedCustom(one) === sortedCustom(other),
  },
  {
    label: C.ROSTER.label,
    fields: ['roster'],
    say: ({ roster }) => C.ROSTER_SAID[roster],
  },
];

/** What the form knew of the tool when it sent the change. */
export interface Before {
  opened: OutsideTool;
  /** The saves since that got no answer. */
  tried: readonly ToolValues[];
  /** The personal fields as they were before mine were ticked and unticked. */
  mine: readonly LtiField[];
}

/** What was typed, put on the tool as it is `now`, and what to say about theirs. */
export function keptOver(
  typed: ToolValues,
  now: OutsideTool,
  { opened, tried, mine }: Before,
): { values: ToolValues; theirs: Theirs } {
  const was = valuesOf(opened);
  const there = valuesOf(now);
  // A parameter the form cannot show is kept by the API, and should not look empty here.
  const parts = fitsLines(now.custom)
    ? PARTS
    : PARTS.filter((part) => !part.fields.includes('custom'));
  const kept = keepParts(was, typed, there, parts, tried);
  const hasOthers = parts.some(
    (part) => !isChanged([was, ...tried], typed, part) && isChanged([was, ...tried], there, part),
  );
  const allowedFields = withMyTicks(now.allowedFields, mine, typed.allowedFields);
  return {
    values: { ...kept.values, allowedFields },
    theirs: { clashes: kept.clashes, hasOthers },
  };
}
