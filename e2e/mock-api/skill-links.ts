// Which skills a course supports, and what finished courses then show for a skill. As in the real
// API, nothing here changes a level.
import {
  CourseSkillsEdit,
  type AssessmentSkillList,
  type CourseSkills,
  type MySkillCourses,
  type PersonCourse,
  type PersonSkillEvidence,
} from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import { COURSE_IDS } from './courses.ts';
import { ok, seenBy, stateOf, type Answer as LearnerAnswer } from './learning.ts';
import { SKILL_IDS, SKILL_NAMES } from './profiles.ts';
import type { Session } from './sessions.ts';

const saved = new Map<string, string[]>();
const keyOf = (token: string, courseId: string): string => `${token} ${courseId}`;
const linksOf = (token: string, courseId: string): string[] =>
  saved.get(keyOf(token, courseId)) ?? [];
const sent = (skillIds: string[]): Answer => ({
  status: 200,
  body: { skillIds } satisfies CourseSkills,
});

export const listAssessmentSkills = (): Answer => ({
  status: 200,
  body: { items: SKILL_NAMES, nextCursor: null } satisfies AssessmentSkillList,
});

export const readSkillLinks = (token: string, courseId: string): Answer =>
  sent(linksOf(token, courseId));

export function saveSkillLinks(token: string, courseId: string, body: unknown): Answer {
  const edit = CourseSkillsEdit.safeParse(body);
  if (!edit.success) {
    return failure('validation_failed');
  }
  if ([...edit.data.was].sort().join() !== linksOf(token, courseId).join()) {
    return failure('conflict');
  }
  const skillIds = [...edit.data.skillIds].sort();
  saved.set(keyOf(token, courseId), skillIds);
  return sent(skillIds);
}

/** What a person finished in the courses this admin linked to a skill. */
export function skillEvidence(token: string, rows: readonly PersonCourse[]): Answer {
  const courses = rows.flatMap(({ course: { id, title }, completedAt, removedAt }) => {
    const links = linksOf(token, id);
    const skills = SKILL_NAMES.filter((skill) => links.includes(skill.id));
    return completedAt === null || removedAt !== null || skills.length === 0
      ? []
      : [{ id, title, completedOn: completedAt.slice(0, 10), skills }];
  });
  return { status: 200, body: { courses, more: false } satisfies PersonSkillEvidence };
}

// The learner's own courses for one skill: one they finished, and one under way.
const linkedTo = (skillId: string): string[] =>
  skillId === SKILL_IDS.forecasting ? [COURSE_IDS.induction, COURSE_IDS.fire] : [];

export function mySkillCourses(session: Session, skillId: string): LearnerAnswer {
  const linked = linkedTo(skillId);
  const courses = seenBy(session)
    .filter(({ course }) => linked.includes(course.id))
    .map((row) => ({
      id: row.course.id,
      title: row.course.title,
      state: stateOf(row),
      completedOn: row.completedDay ?? row.completedAt?.slice(0, 10) ?? null,
    }))
    .sort((one, other) => (other.completedOn ?? '').localeCompare(one.completedOn ?? ''));
  return ok({ courses } satisfies MySkillCourses);
}
