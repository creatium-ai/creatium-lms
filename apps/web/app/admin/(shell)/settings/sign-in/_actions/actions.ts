'use server';

import { answerJoin, saveJoining, type AnswerJoinResult, type SaveJoiningResult } from './joining';
import { addMapping, changeMappingRole, removeMapping } from './mappings';
import type { AddResult, ChangeResult, RemoveResult } from './mappings';
import { createToken, revokeToken } from './tokens';
import type { CreateResult, RevokeResult } from './tokens';

// Server actions, so Next.js checks that a call comes from this site before it runs. Each
// argument is read again as untrusted input by the function it is handed to.
export async function addMappingAction(input: unknown): Promise<AddResult> {
  return addMapping(input);
}

export async function changeMappingRoleAction(
  id: unknown,
  role: unknown,
  seenRole: unknown,
): Promise<ChangeResult> {
  return changeMappingRole(id, role, seenRole);
}

export async function removeMappingAction(id: unknown, seenRole: unknown): Promise<RemoveResult> {
  return removeMapping(id, seenRole);
}

export async function createTokenAction(input: unknown): Promise<CreateResult> {
  return createToken(input);
}

export async function revokeTokenAction(id: unknown): Promise<RevokeResult> {
  return revokeToken(id);
}

export async function saveJoiningAction(input: unknown): Promise<SaveJoiningResult> {
  return saveJoining(input);
}

export async function answerJoinAction(id: unknown, yes: unknown): Promise<AnswerJoinResult> {
  return answerJoin(id, yes);
}
