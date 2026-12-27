import { counted } from './membership-details';

/** The lines about a course category that got another name. */
export const CATEGORY_DETAILS: Readonly<Record<string, (value: string[]) => string>> = {
  category: ([name]) => `Category: ${name}`,
  previousCategory: ([name]) => `Category before: ${name}`,
  courses: ([count = '']) => counted(count, 'course', 'courses'),
};
