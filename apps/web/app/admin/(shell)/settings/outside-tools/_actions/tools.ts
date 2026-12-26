import 'server-only';
import {
  LtiField,
  LtiToolChange,
  LtiToolInput,
  LtiToolParams,
  type LtiToolCheck,
} from '@open-lms/contracts';
import { z } from 'zod';
import {
  changeLtiTool,
  createLtiTool,
  removeLtiTool,
  testLtiTool,
} from '../../../../../_api/lti-tools';
import type { ApiFailure } from '../../../../../_api/admin-call';
import { fieldsOf, type ToolField } from '../_state/form';
import { toOutsideTool, type OutsideTool } from '../_state/tool';
import { changed, reasonOf, refused, type Refused } from './outcome';
import { fieldsToAllow } from './personal-fields';

export type Invalid = { kind: 'invalid'; fields: ToolField[] };
export type AddResult = { kind: 'added'; tool: OutsideTool } | Invalid | Refused;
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

export async function addTool(input: unknown): Promise<AddResult> {
  const body = LtiToolInput.safeParse(input);
  if (!body.success) {
    return FAILED;
  }
  const answer = await createLtiTool(body.data);
  if (!answer.ok) {
    return notSaved(answer);
  }
  changed('added', answer.data.id);
  return { kind: 'added', tool: toOutsideTool(answer.data) };
}

/** The change to send, with the personal fields as they are now and my ticks on them. */
async function changeToSend(
  toolId: string,
  change: LtiToolChange,
  openedWith: unknown,
): Promise<LtiToolChange | Refused> {
  if (change.allowedFields === undefined) {
    return change;
  }
  const was = PersonalFields.safeParse(openedWith);
  if (!was.success) {
    return FAILED;
  }
  const allowedFields = await fieldsToAllow(toolId, was.data, change.allowedFields);
  return 'kind' in allowedFields ? allowedFields : { ...change, allowedFields };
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
  const change = await changeToSend(toolId, body.data, openedWith);
  if ('kind' in change) {
    return change;
  }
  const answer = await changeLtiTool(toolId, change);
  if (!answer.ok) {
    return notSaved(answer);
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
