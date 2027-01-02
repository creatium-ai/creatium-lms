import { ACTIVE_COURSE } from '../_courses/active-course';

export const LEARNER_HOME = '/learner';
export const INBOX_PATH = '/learner/notifications';
export const CALENDAR_PATH = '/learner/calendar';
export const CALENDAR_TITLE = 'Calendar';
/** Everything the person wrote in lessons, for them alone. */
export const NOTES_PATH = '/learner/notes';
export const MESSAGES_PATH = '/learner/messages';
export const NEW_MESSAGE_PATH = `${MESSAGES_PATH}/new`;
/** The old address of the courses to join, which leads to the Courses page. */
export const CATALOG_PATH = '/learner/catalog';
export const MY_COURSES_PATH = '/courses';
export const MY_COURSES_TITLE = 'My courses';
/** Posts and replies. One post has a page of its own, whichever space it is in. */
export const COMMUNITY_PATH = '/learner/community';
export const SETTINGS_PATH = '/settings';
export const SETTINGS_TITLE = 'Settings';
export const MAIN_ID = 'learner-main';

export const conversationPath = (id: string): string => `${MESSAGES_PATH}/${id}`;
/** The first message to somebody. */
export const writeToPath = (personId: string): string => `${NEW_MESSAGE_PATH}/${personId}`;

export const coursePath = (courseId: string): string => `${MY_COURSES_PATH}/${courseId}`;

/** The posts of one course. */
export const discussionPath = (courseId: string): string => `${coursePath(courseId)}/discussion`;

export const postPath = (postId: string, cursor?: string): string =>
  `${COMMUNITY_PATH}/${postId}${cursor === undefined ? '' : `?cursor=${encodeURIComponent(cursor)}`}`;

/** The home, open on one course. Opening it saves nothing: only a pick does. */
export const homeCoursePath = (courseId: string): string =>
  `${LEARNER_HOME}?${ACTIVE_COURSE}=${encodeURIComponent(courseId)}`;

export const WIKI_TITLE = 'Course wiki';
export const wikiPath = (courseId: string): string => `${coursePath(courseId)}/wiki`;

/** Everything in a course by type. The current module on the home opens it. */
export const upskillPath = (courseId: string): string => `${coursePath(courseId)}/upskill`;

/** One item of a course made of several. */
export const itemPath = (courseId: string, itemId: string): string =>
  `${coursePath(courseId)}/items/${itemId}`;
