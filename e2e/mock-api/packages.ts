// Courses that are uploaded packages: what a launch of one opens. The content itself is in
// package-content.ts.
import type { CourseContent, LaunchResponse } from '@open-lms/contracts';
import type { MockCourse } from './courses.ts';
import { MOCK_API_PORT } from './personas.ts';

const MOCK = `http://localhost:${MOCK_API_PORT}`;

type Opened = Pick<LaunchResponse, 'scorm' | 'cmi5'>;

export const isPackage = ({ kind }: CourseContent): boolean => kind === 'scorm' || kind === 'cmi5';

/** Whether it is a content package, which is done when it is opened. */
export const isUntracked = (content: CourseContent | null): boolean =>
  content?.kind === 'scorm' && content.untracked === true;

/** The menu of a content package: a page, and a heading with another under it. */
const MENU = [
  { title: 'Before you come', level: 1, href: 'index.html' },
  { title: 'On site', level: 1 },
  { title: 'Where to park', level: 2, href: 'site/parking.html' },
];

/** What a launch of this course opens; both null for a course that is no package. */
export function openPackage(course: MockCourse, launchId: string, lastsSeconds: number): Opened {
  const kind = course.content?.kind;
  const expiresAt = new Date(Date.now() + lastsSeconds * 1000).toISOString();
  const address = `${MOCK}/__packages/${launchId}/${kind}`;
  if (isUntracked(course.content)) {
    const playerUrl = `${MOCK}/__packages/${launchId}/f/`;
    return {
      scorm: { scormVersion: 'ims', playerUrl, mayRecord: false, menu: MENU, expiresAt },
      cmi5: null,
    };
  }
  if (kind === 'scorm') {
    return {
      scorm: { scormVersion: '1.2', playerUrl: address, mayRecord: false, expiresAt },
      cmi5: null,
    };
  }
  if (kind === 'cmi5') {
    const launchUrl = `${address}?endpoint=${encodeURIComponent(`${MOCK}/xapi/`)}`;
    const launchMethod = course.ownWindow ? 'OwnWindow' : 'AnyWindow';
    return { scorm: null, cmi5: { launchUrl, launchMethod, expiresAt } };
  }
  return { scorm: null, cmi5: null };
}
