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

/** What was typed stays, and what was left empty is as the tool is now. */
function keptOver(now: ToolValues, typed: ToolValues): ToolValues {
  const empty = valuesOf(null);
  const mine = Object.fromEntries(
    Object.entries(typed).filter(
      ([field, value]) => String(value) !== String(empty[field as keyof ToolValues]),
    ),
  );
  const keyKind = typed.keyUrl || typed.keyText ? typed.keyKind : now.keyKind;
  return { ...now, ...mine, keyKind };
}

export function movedTool(tool: OutsideTool, typed: ToolValues) {
  const now = valuesOf(tool);
  const values = keptOver(now, typed);
  const both = SAID.filter(([field]) => now[field] !== '' && values[field].trim() !== now[field]);
  const theirs = both.map(([field, label]) => `${label} (theirs: ${now[field]})`).join(', ');
  return { values, problem: C.movedText(theirs) };
}
