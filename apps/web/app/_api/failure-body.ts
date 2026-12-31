import { z } from 'zod';
import type { ApiFailure } from './call';

/** The error of the API, as far as the web app reads it. */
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

export function lmsLimitOf({ details }: Refusal): ApiFailure['lmsLimit'] {
  const reason = details?.find(({ path }) => path === 'companies')?.message;
  return reason === 'full' || reason === 'account_limit' ? reason : undefined;
}

export const circleOf = ({ details = [] }: Refusal): string[] =>
  details.map(({ message }) => message).filter((title) => typeof title === 'string');
