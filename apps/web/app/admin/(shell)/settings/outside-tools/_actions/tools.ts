import 'server-only';
import {
  AddLtiToolBody,
  LtiField,
  LtiToolChange,
  LtiToolParams,
  LtiTool,
  type LtiToolCheck,
} from '@open-lms/contracts';
import { z } from 'zod';
import {
  changeLtiTool,
  createLtiTool,
  fetchLtiTools,
  removeLtiTool,
  testLtiTool,
} from '../../../../../_api/lti-tools';
import type { ApiFailure, ApiResult } from '../../../../../_api/admin-call';
import { comparedWithSent } from '../_state/as-sent';
import { fieldsOf, SEEN_TOOL_FIELDS, type ToolField } from '../_state/form';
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
/** `now`: the tool as someone else has saved it, null when it could not be read. */
export type Meanwhile = { kind: 'meanwhile'; now: OutsideTool | null };
export type ChangeResult = { kind: 'changed' } | Meanwhile | Invalid | Refused;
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
  const { isAsSent, isOtherKey } = comparedWithSent(answer.data, body.data);
  return isAsSent ? { kind: 'added', tool } : { kind: 'moved', tool, isOtherKey };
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

/** Form fields that someone else saved first. My ticks are retried before this. */
async function madeFromOlder(
  toolId: string,
  paths: readonly string[] = [],
): Promise<Meanwhile | Refused> {
  if (!SEEN_TOOL_FIELDS.some((field) => paths.includes(field))) {
    return FAILED;
  }
  const answer = await fetchLtiTools();
  const now = answer.ok ? answer.data.items.find(({ id }) => id === toolId) : undefined;
  changed('not changed, it was saved by someone else first', toolId);
  return { kind: 'meanwhile', now: now ? toOutsideTool(now) : null };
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
    // A conflict here is about what was seen, not about a course that opens the tool.
    return answer.kind === 'conflict' ? madeFromOlder(toolId, answer.paths) : notSaved(answer);
  }
  changed('changed', toolId);
  return { kind: 'changed' };
}

export async function removeTool(id: unknown, seenUpdatedAt: unknown): Promise<RemoveResult> {
  const toolId = idOf(id);
  const seen = LtiTool.shape.updatedAt.safeParse(seenUpdatedAt);
  if (toolId === null || !seen.success) {
    return FAILED;
  }
  const answer = await removeLtiTool(toolId, seen.data);
  if (!answer.ok) {
    if (answer.kind === 'conflict' && answer.paths?.includes('updatedAt')) {
      return refused('moved');
    }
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
