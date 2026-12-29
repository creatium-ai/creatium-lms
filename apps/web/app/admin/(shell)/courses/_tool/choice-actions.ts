'use server';
import { ChoiceParams, LtiToolParams } from '@open-lms/contracts';
import { startChoice, readChoice } from '../../../../_api/lti-tools';

export async function begin(toolId: string) {
  const params = LtiToolParams.safeParse({ toolId });
  if (!params.success) {
    return null;
  }
  const result = await startChoice(params.data.toolId);
  return result.ok ? result.data : null;
}
export async function poll(choiceId: string) {
  const params = ChoiceParams.safeParse({ choiceId });
  if (!params.success) {
    return null;
  }
  const result = await readChoice(params.data.choiceId);
  return result.ok ? result.data : null;
}
