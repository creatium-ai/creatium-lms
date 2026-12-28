import 'server-only';
import {
  AddLtiToolBody,
  LtiField,
  LtiToolChange,
  LtiToolParams,
  type LtiTool,
  type LtiToolCheck,
} from '@open-lms/contracts';
import { z } from 'zod';
import {
  changeLtiTool,
  createLtiTool,
  removeLtiTool,
  testLtiTool,
} from '../../../../../_api/lti-tools';
import type { ApiFailure, ApiResult } from '../../../../../_api/admin-call';
import { differentPastedKey, sameFields } from '../_state/as-sent';
import { fieldsOf, type ToolField } from '../_state/form';
import { toOutsideTool, type OutsideTool } from '../_state/tool';
import { changed, reasonOf, refused, type Refused } from './outcome';
import { changeWithMyTicks } from './personal-fields';

export type Invalid = { kind: 'invalid'; fields: ToolField[] };
/** `moved`: it is there since an earlier try, and is not as sent now. */
export type AddResult =
  | { kind: 'added'; tool: OutsideTool }
  | { kind: 'moved'; tool: OutsideTool; isOtherKey: boolean }
  | Invalid
  | Refused;
export type ChangeResult = { kind: 'changed' } | Invalid | Refused;
export type RemoveResult = { kind: 'removed' } | Refused;
export type TestResult = { kind: 'tested'; check: LtiToolCheck } | Refused;

const FAILED = refused('failed');
const PersonalFields = z.array(LtiField);

const idOf = (id: unknown): string | null => {
  const params = LtiToolParams.safeParse({ toolId: id });
  return params.success ? params.data.toolId : null;
};

function notSaved(failure: ApiFailure): Invalid | Refused {
  const fields = failure.kind === 'invalid' ? fieldsOf(failure.paths) : [];
  return fields.length > 0 ? { kind: 'invalid', fields } : reasonOf(failure);
}

/** `otherKey`: the admin pasted different text on an earlier try. */
export async function addTool(input: unknown, otherKey?: unknown): Promise<AddResult> {
  const body = AddLtiToolBody.safeParse(input);
  if (!body.success) {
    return FAILED;
  }
  const answer = await createLtiTool(body.data);
  if (!answer.ok) {
    return answer.kind === 'conflict' ? refused('gone') : notSaved(answer);
  }
  changed('added', answer.data.id);
  const tool = toOutsideTool(answer.data);
  const isOtherKey = otherKey === true || differentPastedKey(answer.data, body.data);
  return sameFields(answer.data, body.data) && !isOtherKey
    ? { kind: 'added', tool }
    : { kind: 'moved', tool, isOtherKey };
}

/** Sends the change, with my ticks on the personal fields as they are now. */
async function sendChange(
  toolId: string,
  { allowedFields, ...change }: LtiToolChange,
  openedWith: unknown,
): Promise<ApiResult<LtiTool> | Refused> {
  if (allowedFields === undefined) {
    return changeLtiTool(toolId, change);
  }
  const was = PersonalFields.safeParse(openedWith);
  return was.success ? changeWithMyTicks(toolId, { ...change, allowedFields }, was.data) : FAILED;
}

/** `openedWith`: the personal fields the tool was allowed when the form opened. */
export async function changeTool(
  id: unknown,
  input: unknown,
  openedWith: unknown,
): Promise<ChangeResult> {
  const toolId = idOf(id);
  const body = LtiToolChange.safeParse(input);
  if (toolId === null || !body.success) {
    return FAILED;
  }
  const answer = await sendChange(toolId, body.data, openedWith);
  if (!('ok' in answer)) {
    return answer;
  }
  if (!answer.ok) {
    // A conflict here is about the personal fields, not about a course that opens the tool.
    return answer.kind === 'conflict' ? FAILED : notSaved(answer);
  }
  changed('changed', toolId);
  return { kind: 'changed' };
}

export async function removeTool(id: unknown): Promise<RemoveResult> {
  const toolId = idOf(id);
  if (toolId === null) {
    return FAILED;
  }
  const answer = await removeLtiTool(toolId);
  if (!answer.ok) {
    return reasonOf(answer);
  }
  changed('removed', toolId);
  return { kind: 'removed' };
}

/** Has the API call the addresses of a saved tool. Nothing is changed. */
export async function testTool(id: unknown): Promise<TestResult> {
  const toolId = idOf(id);
  if (toolId === null) {
    return FAILED;
  }
  const answer = await testLtiTool(toolId);
  if (answer.ok) {
    return { kind: 'tested', check: answer.data };
  }
  return answer.kind === 'too_many' ? refused('too_many') : reasonOf(answer);
}
