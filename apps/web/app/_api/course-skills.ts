import 'server-only';
import { CourseSkills, type CourseSkillsEdit, PersonSkillEvidence } from '@open-lms/contracts';
import { callAdminApi } from './admin-call';

const pathOf = (id: string) => `/courses/${encodeURIComponent(id)}/skills`;

export const fetchCourseSkills = (courseId: string) =>
  callAdminApi({ path: pathOf(courseId), shape: CourseSkills });

export const saveCourseSkills = (courseId: string, body: CourseSkillsEdit) =>
  callAdminApi({ path: pathOf(courseId), method: 'PUT', body, shape: CourseSkills });

/** What one person finished for the skills of the company. */
export const fetchSkillEvidence = (personId: string) =>
  callAdminApi({
    path: `/progress/people/${encodeURIComponent(personId)}/skill-evidence`,
    shape: PersonSkillEvidence,
  });
