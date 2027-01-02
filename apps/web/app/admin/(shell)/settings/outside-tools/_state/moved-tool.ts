import * as C from '../_copy/form';
import { valuesOf, type PlainField, type ToolValues } from './form';
import type { OutsideTool } from './tool';

/** The fields that are compared in words. The custom lines go by their own name. */
const SAID: readonly [PlainField | 'custom', string][] = [
  ...(['name', 'loginUrl', 'targetLinkUri', 'redirectUris', 'keyUrl'] as const).map(
    (field): [PlainField, string] => [field, C.FIELDS[field].label],
  ),
  ['custom', 'Custom parameters'],
];

/**
 * What was typed stays, and what was left empty is as the tool is now. The ticks for personal data
 * are always as they are now: one that somebody took away must be made again, to be seen.
 */
function keptOver(now: ToolValues, typed: ToolValues): ToolValues {
  const empty = valuesOf(null);
  const mine = Object.fromEntries(
    Object.entries(typed).filter(
      ([field, value]) => String(value) !== String(empty[field as keyof ToolValues]),
    ),
  );
  const keyKind = typed.keyUrl || typed.keyText ? typed.keyKind : now.keyKind;
  return { ...now, ...mine, keyKind, allowedFields: now.allowedFields, roster: now.roster };
}

/** What the tool has otherwise than the form. It can be empty there. */
function differences(now: ToolValues, values: ToolValues): string {
  const lines = SAID.filter(([field]) => values[field].trim() !== now[field]).map(
    ([field, label]) => `${label} (now: ${now[field] || 'empty'})`,
  );
  const kind = C.KEY_KINDS.find(({ value }) => value === now.keyKind)?.label;
  return [
    ...lines,
    ...(values.keyKind === now.keyKind ? [] : [`${C.KEY_KIND} (now: ${kind})`]),
  ].join(', ');
}

const isOtherTicks = (one: ToolValues, other: ToolValues): boolean =>
  one.roster !== other.roster ||
  String([...one.allowedFields].sort()) !== String([...other.allowedFields].sort());

export function movedTool(tool: OutsideTool, typed: ToolValues, isOtherKey: boolean) {
  const now = valuesOf(tool);
  const values = keptOver(now, typed);
  const problem = C.movedText(differences(now, values), isOtherTicks(now, typed), isOtherKey);
  return { values, problem };
}
