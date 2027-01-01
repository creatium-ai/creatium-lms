import 'server-only';
import {
  type AddPageBody,
  BrandPicture,
  ItemPage,
  type ItemParams,
  LessonPage,
  LessonPicture,
  PageDraft,
  PageDraftStatus,
  PageExplanation,
  PageVersion,
  PageVersions,
  SavedPage,
  type SavePageBody,
  type ItemPictureParams,
  type PictureBody,
} from '@open-lms/contracts';
import { callApi, type ApiResult } from './call';

const PAGES = '/lesson-pages';
const PICTURES = '/lesson-pictures';
const one = (root: string, id: string): string => `${root}/${encodeURIComponent(id)}`;
const versions = (id: string) => one(PAGES, id) + '/versions';

export const listPageVersions = (id: string) =>
  callApi({ method: 'GET', path: versions(id), shape: PageVersions });

export const readPageVersion = (id: string, version: string) =>
  callApi({ method: 'GET', path: one(versions(id), version), shape: PageVersion });

export const restorePageVersion = (id: string, version: string, body: unknown) =>
  callApi({
    method: 'POST',
    path: one(versions(id), version) + '/restore',
    body,
    shape: SavedPage,
  });

const DRAFT = '/page-draft';
export const pageDraftStatus = () =>
  callApi({ method: 'GET', path: DRAFT, shape: PageDraftStatus });

// The provider has up to two minutes to answer.
export const draftLessonPage = (body: unknown) =>
  callApi({ method: 'POST', path: DRAFT, body, shape: PageDraft, timeoutMs: 125_000 });

/** The API checks every page again, so what the browser sent is passed on as it came. */
export const addLessonPage = (body: unknown): Promise<ApiResult<SavedPage>> =>
  callApi({ method: 'POST', path: PAGES, body: body as AddPageBody, shape: SavedPage });

export const readLessonPage = (pageId: string): Promise<ApiResult<LessonPage>> =>
  callApi({ method: 'GET', path: one(PAGES, pageId), shape: LessonPage });

export const saveLessonPage = (pageId: string, body: unknown): Promise<ApiResult<SavedPage>> =>
  callApi({
    method: 'PUT',
    path: one(PAGES, pageId),
    body: body as SavePageBody,
    shape: SavedPage,
  });

export const addLessonPicture = (body: unknown): Promise<ApiResult<LessonPicture>> =>
  callApi({ method: 'POST', path: PICTURES, body: body as PictureBody, shape: LessonPicture });

export const readLessonPicture = (pictureId: string): Promise<ApiResult<BrandPicture>> =>
  callApi({ method: 'GET', path: one(PICTURES, pictureId), shape: BrandPicture });

/** The words around the package of a lesson in one of the person's own courses. */
export const readMyItemPage = (at: ItemParams): Promise<ApiResult<ItemPage>> =>
  callApi({
    method: 'GET',
    path: `${one('/me/courses', at.courseId)}${one('/items', at.itemId)}/page`,
    shape: ItemPage,
  });

/** A lesson in short, by the company's AI provider. It has up to two minutes to answer. */
export const explainMyItemPage = (at: ItemParams): Promise<ApiResult<PageExplanation>> =>
  callApi({
    method: 'POST',
    path: `${one('/me/courses', at.courseId)}${one('/items', at.itemId)}/explanation`,
    shape: PageExplanation,
    timeoutMs: 125_000,
  });

/** A picture in a lesson of one of the person's own courses. */
export const readMyLessonPicture = (at: ItemPictureParams): Promise<ApiResult<BrandPicture>> =>
  callApi({
    method: 'GET',
    path: `${one('/me/courses', at.courseId)}${one('/items', at.itemId)}${one('/pictures', at.pictureId)}`,
    shape: BrandPicture,
  });
