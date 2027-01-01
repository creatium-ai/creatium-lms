import { SHARED_FIELDS } from './tool-fields';

/** What the log calls each setting of a course. */
export const COURSE_FIELDS: Readonly<Record<string, string>> = {
  title: 'name',
  description: 'description',
  objectives: 'learning objectives',
  category: 'category',
  thumbnailUrl: 'picture',
  content: 'content',
  inOrder: 'lesson order',
  certificates: 'certificate settings',
  grades: 'grade settings',
  catalog: 'whether people can enroll themselves',
  enabled: 'whether it asks for feedback',
  withNames: 'whether answers show names',
  questions: 'feedback questions',
  ...SHARED_FIELDS,
};
