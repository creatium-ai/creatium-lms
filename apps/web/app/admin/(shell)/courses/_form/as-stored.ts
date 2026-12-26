import { storedAddress, type CourseWas } from '@open-lms/contracts';
import { CONTENT_FIELDS, type FormValues } from './course-form';
import { secondsOf } from './length';
import { linesOf } from './objectives';

// The category has a way of its own, `categoryToSave`: its new name is shown in place of the old.
export const DETAILS = ['title', 'description', 'objectives', 'content'] as const;
export type Detail = (typeof DETAILS)[number];

export const fieldsOf = (detail: Detail): readonly (keyof FormValues)[] =>
  detail === 'content' ? CONTENT_FIELDS : [detail];

/** The values of a form, and the uploaded video the course had with them. */
export interface Known {
  values: FormValues;
  videoId: string | null;
}

/** What the course opens, as one value. A video without an address is an uploaded file. */
export function contentIn({ values, videoId }: Known): CourseWas['content'] {
  const url = storedAddress(values.url.trim());
  if (values.kind === 'link') {
    return url === '' ? null : { kind: 'link', url, completionRule: values.completionRule };
  }
  const video = { kind: 'video', completionPercent: Number(values.percent) } as const;
  return url === ''
    ? { ...video, durationSeconds: null, ...(videoId ? { videoId } : {}) }
    : { ...video, url, durationSeconds: secondsOf(values) };
}

function plain(known: Known, detail: Detail): string {
  const { values } = known;
  if (detail === 'content') {
    return JSON.stringify(contentIn(known));
  }
  return detail === 'objectives'
    ? linesOf(values.objectives).filter(Boolean).join('\n')
    : values[detail].replace(/\r\n?/g, '\n').trim();
}

/** Whether both come to the same once they are stored, however they were typed. */
export const isSame = (one: Known, other: Known, detail: Detail): boolean =>
  plain(one, detail) === plain(other, detail);
