import 'server-only';
import type { ApiFailure } from '../../../../_api/admin-call';
import { errorsOfPaths, type FieldErrors } from '../_form/course-form';
import { CHANGE_COPY } from '../_tool/change-copy';
import { expiredChoice, failureOf, type Failure } from './outcome';

export type AtFields = { kind: 'invalid'; errors: FieldErrors };

/** The fields that were refused. An older API that does not know `was` refuses the body as a whole. */
const refusedFor = (paths: readonly string[]): AtFields | Failure =>
  paths.includes('body')
    ? { kind: 'failed', requestId: null }
    : { kind: 'invalid', errors: errorsOfPaths(paths) };

/** What a refused save says at the fields of the form. Null when it is about no field. */
export function atFields(answer: ApiFailure): AtFields | Failure | null {
  if (answer.kind === 'invalid') {
    return refusedFor(answer.paths);
  }
  return answer.kind === 'conflict' && answer.companyLimit?.of === 'categories'
    ? { kind: 'invalid', errors: { category: answer.companyLimit.message } }
    : null;
}

export function refusedToolCreation(answer: ApiFailure): AtFields | Failure {
  if (expiredChoice(answer)) {
    return { kind: 'choice_expired' };
  }
  if (answer.kind === 'invalid' && answer.paths.some((path) => path.endsWith('content.url'))) {
    return { kind: 'invalid', errors: { url: CHANGE_COPY.urlWrong } };
  }
  return answer.kind === 'invalid' && answer.paths.some((path) => path.includes('content'))
    ? { kind: 'conflict' }
    : (atFields(answer) ?? failureOf(answer));
}
