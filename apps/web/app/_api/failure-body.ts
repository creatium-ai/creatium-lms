import { PeopleHash } from '@open-lms/contracts';
import { z } from 'zod';
import type { ApiFailure, FailureCode } from './call';

/** An error as the API writes it. Its texts never go to a page. */
export const FailureBody = z.object({
  error: z.object({
    code: z.string(),
    requestId: z.string().optional(),
    limit: z.int().positive().optional().catch(undefined),
    refused: z.int().positive().optional().catch(undefined),
    details: z
      .array(
        z.object({
          path: z.string(),
          message: z.unknown().optional(),
          line: z.int().positive().optional().catch(undefined),
          column: z.int().positive().optional().catch(undefined),
        }),
      )
      .optional()
      .catch(undefined),
  }),
});

type Refusal = z.infer<typeof FailureBody>['error'];
export type Details = Refusal['details'];

/** What a refusal names. Never the API's words about it. */
export function namedIn(details: Details): Pick<ApiFailure, 'paths' | 'line' | 'column'> {
  const line = details?.find((detail) => detail.line)?.line;
  const column = details?.find((detail) => detail.column)?.column;
  return {
    ...(details ? { paths: details.map(({ path }) => path) } : {}),
    ...(line ? { line } : {}),
    ...(column ? { column } : {}),
  };
}

const said = ({ details }: Refusal, at: string): unknown =>
  details?.find(({ path }) => path === at)?.message;

function lmsLimitOf(error: Refusal): ApiFailure['lmsLimit'] {
  const reason = said(error, 'companies');
  return reason === 'full' || reason === 'account_limit' ? reason : undefined;
}

const COMPANY_LIMITS: ReadonlySet<FailureCode> = new Set([
  'company_people_limit',
  'company_storage_limit',
  'company_categories_limit',
]);

const circleOf = ({ details = [] }: Refusal): string[] =>
  details.map(({ message }) => message).filter((title) => typeof title === 'string');

type More = Omit<ApiFailure, 'code' | 'status' | 'requestId'>;

/** What a conflict tells of itself. The hash goes back as it came, so only in its agreed shape. */
function ofConflict(error: Refusal): More | null {
  const named = namedIn(error.details);
  const lmsLimit = lmsLimitOf(error);
  if (lmsLimit) {
    return { ...named, lmsLimit };
  }
  const peopleHash = PeopleHash.safeParse(said(error, 'seenPeopleHash')).data;
  return peopleHash ? { ...named, peopleHash } : null;
}

/** What a refusal says besides its code and where it is. Null when that is all. */
export function moreOf(
  { code, status }: Pick<ApiFailure, 'code' | 'status'>,
  error: Refusal,
): More | null {
  if (code === 'conflict') {
    return ofConflict(error);
  }
  if (code === 'course_circle') {
    return { circle: circleOf(error) };
  }
  const { limit, refused } = error;
  return status === 409 && limit && COMPANY_LIMITS.has(code) ? { limit, refused } : null;
}
