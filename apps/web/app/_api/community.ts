import 'server-only';
import {
  CommunityPost,
  CommunityPosts,
  CommunityReports,
  CommunitySettings,
  CommunityWritten,
  type CreateCommunityPostBody,
  type CreateCommunityReplyBody,
  type EditCommunityBody,
} from '@open-lms/contracts';
import { z } from 'zod';
import { callAdminApi } from './admin-call';
import { callApi } from './call';

const MINE = '/me/community';
const SETTINGS = '/admin/community';
const REPORTS = '/community/reports';
const DELETE = 'DELETE';
const nothing = z.null();
const one = (id: string): string => `${MINE}/${encodeURIComponent(id)}`;
const run = (id: string): string => `/community/posts/${encodeURIComponent(id)}`;

export interface PostsAsked {
  /** The space of this course. Left out: the one of the whole company. */
  courseId?: string;
  limit?: string;
  search?: string;
  cursor?: string;
}

export const communityPosts = ({ courseId, limit, search, cursor }: PostsAsked) =>
  callApi({
    method: 'GET',
    path: MINE,
    query: { courseId, limit, search, cursor },
    shape: CommunityPosts,
  });
export const communityPost = (id: string, cursor?: string) =>
  callApi({ method: 'GET', path: one(id), query: { cursor }, shape: CommunityPost });

export const writePost = (body: CreateCommunityPostBody) =>
  callApi({ method: 'POST', path: MINE, body, shape: CommunityWritten });
export const writeReply = (postId: string, body: CreateCommunityReplyBody) =>
  callApi({ method: 'POST', path: `${one(postId)}/replies`, body, shape: CommunityWritten });
export const editPost = (id: string, body: EditCommunityBody) =>
  callApi({ method: 'PUT', path: one(id), body, shape: nothing });
export const deletePost = (id: string) =>
  callApi({ method: DELETE, path: one(id), shape: nothing });
export const reportPost = (id: string) =>
  callApi({ method: 'POST', path: `${one(id)}/report`, shape: nothing });

/** What only somebody who runs the space may do. */
export const communityReports = (courseId?: string) =>
  callApi({ method: 'GET', path: REPORTS, query: { courseId }, shape: CommunityReports });
export const closeReports = (id: string) =>
  callApi({ method: DELETE, path: `${REPORTS}/${encodeURIComponent(id)}`, shape: nothing });
export const removePost = (id: string) =>
  callApi({ method: DELETE, path: run(id), shape: nothing });
export const closePost = (id: string, closed: boolean) =>
  callApi({ method: 'PUT', path: `${run(id)}/closed`, body: { closed }, shape: nothing });
export const pinPost = (id: string, pinned: boolean) =>
  callApi({ method: 'PUT', path: `${run(id)}/pinned`, body: { pinned }, shape: nothing });

export const fetchCommunitySettings = () =>
  callAdminApi({ path: SETTINGS, shape: CommunitySettings });
export const changeCommunitySettings = (body: CommunitySettings) =>
  callAdminApi({ method: 'PUT', path: SETTINGS, body, shape: CommunitySettings });

const discussion = (courseId: string): string =>
  `/courses/${encodeURIComponent(courseId)}/discussion`;
export const fetchCourseDiscussion = (courseId: string) =>
  callAdminApi({ path: discussion(courseId), shape: CommunitySettings });
export const changeCourseDiscussion = (courseId: string, body: CommunitySettings) =>
  callAdminApi({ method: 'PUT', path: discussion(courseId), body, shape: CommunitySettings });
