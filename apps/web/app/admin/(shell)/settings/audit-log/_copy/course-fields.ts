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
  outlineLayout: 'how learners see the lessons',
  certificates: 'certificate settings',
  grades: 'grade settings',
  glossary: 'whether people can suggest glossary terms',
  skills: 'the skills it supports',
  catalog: 'whether people can enroll themselves',
  joining: 'how people join',
  joinCode: 'the code to join',
  enabled: 'whether it asks for feedback',
  withNames: 'whether answers show names',
  questions: 'feedback questions',
  ...SHARED_FIELDS,
};
