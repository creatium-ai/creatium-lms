'use server';

import { DomainJoinChanges, type DomainJoinSettings } from '@open-lms/contracts';
import { updateDomainJoin } from '../../../../../_api/domain-join';
import { showFresh } from './outcome';

export type JoinSaveResult =
  | { kind: 'saved'; settings: DomainJoinSettings }
  | { kind: 'invalid' | 'dns' | 'claimed' | 'conflict' | 'wait' | 'failed' };

export async function saveDomainJoin(input: unknown): Promise<JoinSaveResult> {
  const body = DomainJoinChanges.safeParse(input);
  if (!body.success) {
    return { kind: 'invalid' };
  }
  const answer = await updateDomainJoin(body.data);
  if (answer.ok) {
    showFresh();
    return { kind: 'saved', settings: answer.data };
  }
  if (answer.kind === 'invalid') {
    return { kind: answer.paths.includes('body.dns') ? 'dns' : 'invalid' };
  }
  if (answer.kind === 'conflict') {
    return { kind: answer.paths?.includes('body.domains') ? 'claimed' : 'conflict' };
  }
  return { kind: answer.kind === 'wait' ? 'wait' : 'failed' };
}
