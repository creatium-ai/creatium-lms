import { SHARED_FIELDS } from './tool-fields';

/** What a change to a course was about. */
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
  skills: 'the skills it supports',
  catalog: 'whether people can enroll themselves',
  joining: 'how people join',
  joinCode: 'the code to join',
  enabled: 'whether it asks for feedback',
  withNames: 'whether answers show names',
  questions: 'feedback questions',
  ...SHARED_FIELDS,
};
