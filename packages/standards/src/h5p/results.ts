/** What is read of an xAPI statement that H5P content makes. Any part of it can be missing. */
export interface H5pStatement {
  verb?: { id?: string };
  context?: { contextActivities?: { parent?: unknown } };
  result?: {
    success?: boolean;
    score?: { raw?: number; max?: number; scaled?: number };
  };
}

/** Values of SCORM 1.2, in the order they are set. */
export type Values = readonly (readonly [element: string, value: string])[];

const VERB = 'http://adlnet.gov/expapi/verbs/';
const DONE: ReadonlySet<string | undefined> = new Set([`${VERB}completed`, `${VERB}answered`]);
const HUNDRED = 100;

/** A part inside the content speaks for itself alone. Only the whole says that the lesson is done. */
function isOfPart({ context }: H5pStatement): boolean {
  const parent = context?.contextActivities?.parent;
  return Array.isArray(parent) ? parent.length > 0 : Boolean(parent);
}

type Score = NonNullable<NonNullable<H5pStatement['result']>['score']>;

/** The share that was right, 0 to 1. Undefined when there was nothing to score. */
function shareOf({ raw, max, scaled }: Score = {}): number | undefined {
  const share = scaled ?? (raw !== undefined && max ? raw / max : undefined);
  return share !== undefined && Number.isFinite(share)
    ? Math.min(1, Math.max(0, share))
    : undefined;
}

/** What a statement means for the lesson, or undefined when it is not about the whole of it. */
export function valuesOf(statement: H5pStatement): Values | undefined {
  if (!DONE.has(statement.verb?.id) || isOfPart(statement)) {
    return undefined;
  }
  const share = shareOf(statement.result?.score);
  const score: Values =
    share === undefined
      ? []
      : [
          ['cmi.core.score.min', '0'],
          ['cmi.core.score.max', String(HUNDRED)],
          ['cmi.core.score.raw', String(Math.round(share * HUNDRED * HUNDRED) / HUNDRED)],
        ];
  // Less than full marks is no failure: H5P has no pass mark of its own.
  const status = statement.result?.success === true ? 'passed' : 'completed';
  return [...score, ['cmi.core.lesson_status', status]];
}
