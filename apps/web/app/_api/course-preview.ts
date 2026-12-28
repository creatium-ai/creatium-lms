import 'server-only';
import {
  CaptionLanguage,
  Captions,
  CourseParams,
  ItemLaunchResponse,
  ItemPage,
} from '@open-lms/contracts';
import { callApi, type ApiCallContext, type ApiResult } from './call';
import { MyOutline } from './my-outline';
import { previewItemAt } from './preview-address';

/**
 * A course as its learners see it, for someone who may change it. Nothing here starts an attempt:
 * the API can only read for these addresses.
 */

// An id goes into the address of the call, so anything but an id never gets that far.
const NO_SUCH_THING = {
  ok: false,
  failure: { code: 'not_found', status: 404, requestId: null },
} as const;

type Given = Readonly<Record<string, string>>;

export async function readPreviewOutline(
  given: Given,
  context?: ApiCallContext,
): Promise<ApiResult<MyOutline>> {
  const at = CourseParams.safeParse(given);
  return at.success
    ? callApi(
        { method: 'GET', path: `/courses/${at.data.courseId}/preview/outline`, shape: MyOutline },
        context,
      )
    : NO_SUCH_THING;
}

/** What a lesson opens. The attempt in the answer is made up, and is kept nowhere. */
export async function openPreviewItem(
  given: Given,
  context?: ApiCallContext,
): Promise<ApiResult<ItemLaunchResponse>> {
  const at = previewItemAt(given);
  return at === null
    ? NO_SUCH_THING
    : callApi({ method: 'POST', path: `${at}/open`, shape: ItemLaunchResponse }, context);
}

/** The words around the package of a lesson. */
export async function readPreviewPage(
  given: Given,
  context?: ApiCallContext,
): Promise<ApiResult<ItemPage>> {
  const at = previewItemAt(given);
  return at === null
    ? NO_SUCH_THING
    : callApi({ method: 'GET', path: `${at}/page`, shape: ItemPage }, context);
}

export async function readPreviewCaptions(
  given: Given,
  context?: ApiCallContext,
): Promise<ApiResult<Captions>> {
  const at = previewItemAt(given);
  const language = CaptionLanguage.safeParse(given.language);
  return at === null || !language.success
    ? NO_SUCH_THING
    : callApi({ method: 'GET', path: `${at}/captions/${language.data}`, shape: Captions }, context);
}
