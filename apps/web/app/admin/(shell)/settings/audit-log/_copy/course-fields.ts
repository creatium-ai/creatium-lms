/** What was changed of a course, by the field's name in the record. */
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
  catalog: 'whether people can enroll themselves',
  joining: 'how people join',
  joinCode: 'the code to join',
  enabled: 'whether it asks for feedback',
  withNames: 'whether answers show names',
  questions: 'feedback questions',
};
