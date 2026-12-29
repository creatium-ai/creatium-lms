import type { Course } from '@open-lms/contracts';
import { failure } from './answers.ts';

/** Refuses to delete a course that was a draft when it was seen, and is published by now. */
export const publishedUnseen = (
  { published }: Pick<Course, 'published'>,
  query: URLSearchParams,
) =>
  published && query.get('wasPublished') === 'false'
    ? failure('conflict', [{ path: 'wasPublished', message: 'mock: it is published now' }])
    : null;
