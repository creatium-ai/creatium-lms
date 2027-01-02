'use server';

import { SendMessageBody, type SentMessage } from '@open-lms/contracts';
import { z } from 'zod';
import type { ApiResult } from '../../../_api/call';
import {
  blockPerson,
  deleteMessage,
  markConversationRead,
  reportMessage,
  sendMessage,
  setMyMessages,
} from '../../../_api/messages';

export type SendAnswer =
  { ok: true; message: SentMessage } | { ok: false; why: 'unreachable' | 'limit' | 'failed' };
export type Answer = 'done' | 'limit' | 'failed';

const Of = z.object({ id: z.guid(), messageId: z.guid() });
const LIMIT = 'too_many_requests';

async function told(call: Promise<ApiResult<null>>): Promise<Answer> {
  const result = await call;
  if (result.ok) {
    return 'done';
  }
  return result.failure.code === LIMIT ? 'limit' : 'failed';
}

export async function send(input: unknown): Promise<SendAnswer> {
  const body = SendMessageBody.safeParse(input);
  if (!body.success) {
    return { ok: false, why: 'failed' };
  }
  const result = await sendMessage(body.data);
  if (result.ok) {
    return { ok: true, message: result.data };
  }
  const { code } = result.failure;
  if (code === LIMIT) {
    return { ok: false, why: 'limit' };
  }
  return { ok: false, why: code === 'not_found' ? 'unreachable' : 'failed' };
}

export const turnMine = async (on: boolean): Promise<Answer> => told(setMyMessages(on));

export const block = async (id: string, blocked: boolean): Promise<Answer> =>
  z.guid().safeParse(id).success ? told(blockPerson(id, blocked)) : 'failed';

async function onMessage(
  input: unknown,
  change: (id: string, messageId: string) => Promise<ApiResult<null>>,
): Promise<Answer> {
  const of = Of.safeParse(input);
  return of.success ? told(change(of.data.id, of.data.messageId)) : 'failed';
}

export const readTo = async (input: unknown): Promise<Answer> =>
  onMessage(input, markConversationRead);
export const remove = async (input: unknown): Promise<Answer> => onMessage(input, deleteMessage);
export const report = async (input: unknown): Promise<Answer> => onMessage(input, reportMessage);
