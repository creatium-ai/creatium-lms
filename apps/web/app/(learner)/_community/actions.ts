'use server';

import {
  CreateCommunityPostBody,
  CreateCommunityReplyBody,
  EditCommunityBody,
} from '@open-lms/contracts';
import { z } from 'zod';
import type { ApiFailure, ApiResult } from '../../_api/call';
import {
  closePost,
  closeReports,
  deletePost,
  editPost,
  pinPost,
  removePost,
  reportPost,
  writePost,
  writeReply,
} from '../../_api/community';
import type { Ending } from './words';

const ID = z.guid();

/** A conflict names what it is about: a closed post, a full list of pins, or a newer text. */
function endingOf({ code, paths = [] }: ApiFailure): Ending {
  if (code === 'too_many_requests') {
    return 'limit';
  }
  if (code === 'not_found') {
    return 'gone';
  }
  if (code !== 'conflict') {
    return 'failed';
  }
  const named: readonly [string, Ending][] = [
    ['closed', 'closed'],
    ['pinned', 'full'],
    ['text', 'changed'],
  ];
  return named.find(([path]) => paths.includes(path))?.[1] ?? 'failed';
}

async function told(call: Promise<ApiResult<unknown>>): Promise<Ending> {
  const result = await call;
  return result.ok ? 'done' : endingOf(result.failure);
}

export async function post(input: unknown): Promise<Ending> {
  const body = CreateCommunityPostBody.safeParse(input);
  return body.success ? told(writePost(body.data)) : 'failed';
}

export async function reply(postId: string, input: unknown): Promise<Ending> {
  const body = CreateCommunityReplyBody.safeParse(input);
  return body.success && ID.safeParse(postId).success
    ? told(writeReply(postId, body.data))
    : 'failed';
}

export async function edit(id: string, input: unknown): Promise<Ending> {
  const body = EditCommunityBody.safeParse(input);
  return body.success && ID.safeParse(id).success ? told(editPost(id, body.data)) : 'failed';
}

const CHANGES = {
  delete: deletePost,
  report: reportPost,
  remove: removePost,
  keep: closeReports,
  close: (id: string) => closePost(id, true),
  open: (id: string) => closePost(id, false),
  pin: (id: string) => pinPost(id, true),
  unpin: (id: string) => pinPost(id, false),
};
export type Change = keyof typeof CHANGES;
const Name = z.enum(Object.keys(CHANGES) as [Change, ...Change[]]);

/** One press on one post or reply. */
export async function change(name: Change, id: string): Promise<Ending> {
  const known = Name.safeParse(name);
  return known.success && ID.safeParse(id).success ? told(CHANGES[known.data](id)) : 'failed';
}
