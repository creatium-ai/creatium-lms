import type { LtiToolChange } from '@open-lms/contracts';
import type { Theirs } from '../../../../_form/save-seen';
import { changeToolAction } from '../_actions/actions';
import type { ChangeResult } from '../_actions/tools';
import { beforeMyTicks } from '../_state/allowed';
import { fitsLines } from '../_state/custom';
import { checkTool, type ToolValues } from '../_state/form';
import { keptOver } from '../_state/meanwhile';
import type { OutsideTool } from '../_state/tool';

export interface Change {
  body: LtiToolChange;
  values: ToolValues;
  opened: OutsideTool;
  tried: readonly ToolValues[];
}

export interface Saved {
  result: ChangeResult;
  /** What the form has to show now. */
  values: ToolValues;
  /** The tool as someone else has saved it: the form goes on from there. */
  now?: OutsideTool;
  /** Left out when there is nothing to say. Null: what they saved could not be read. */
  theirs?: Theirs | null;
}

// Another try is needed only when someone else saves between my read and my write.
const TRIES = 3;

/**
 * Saves the change. When someone else saved first and nothing typed here is in the way, as after a
 * save of its own that got no answer, it goes on top of that without a question.
 */
export async function saveChange(id: string, change: Change, triesLeft = TRIES): Promise<Saved> {
  const { body, values, opened, tried } = change;
  const seen = [opened.allowedFields, ...tried.map((one) => one.allowedFields)];
  const mine = beforeMyTicks(values.allowedFields, seen);
  const result = await changeToolAction(id, body, mine);
  if (result.kind !== 'meanwhile') {
    return { result, values };
  }
  const { now } = result;
  if (!now) {
    return { result, values, theirs: null };
  }
  const kept = keptOver(values, now, { opened, tried, mine });
  const met = { result, values: kept.values, now, theirs: kept.theirs };
  // Parameters the box cannot show cannot be compared here, so the person is told.
  if (kept.theirs.clashes.length > 0 || !fitsLines(now.custom) || triesLeft <= 1) {
    return met;
  }
  const again = checkTool(kept.values, now);
  if (!again.ok) {
    return met;
  }
  const next = { body: again.body, values: kept.values, opened: now, tried: [] };
  if (Object.keys(again.body).length === 0) {
    return { result: { kind: 'changed' }, values: kept.values, now };
  }
  return { now, ...(await saveChange(id, next, triesLeft - 1)) };
}
