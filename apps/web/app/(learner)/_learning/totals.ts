import type {
  LearnerProfile,
  MyLearningSummary,
  MySkillCourses,
  SkillPlan,
} from '@open-lms/contracts';
import { percentSoFar } from '../../admin/_ui/percent';
import { coursePath } from '../_ui/routes';
import { ACTION } from './course-upskill';
import type { CourseTotals, SkillProgress, Upskill, UpskillItem } from './model';

const monthName = new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' });
const day = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' });

/**
 * What a person's courses add up to, as the page shows it. Every figure is the server's. A course
 * completed before lessons were added is in progress again, as its card says.
 */
export function totalsOf({
  courses,
  reopened,
  dueSoon,
  timeSpentSeconds,
  months,
  recent,
  lastUnfinishedCourseId,
}: MyLearningSummary): CourseTotals {
  return {
    all: courses.total,
    finished: courses.completed - reopened,
    inProgress: courses.inProgress + reopened,
    notStarted: courses.notStarted,
    dueSoon,
    timeSpentSeconds,
    months: months.map(({ month, completed }) => ({
      id: month,
      label: monthName.format(new Date(`${month}-01`)),
      finished: completed,
    })),
    ...(lastUnfinishedCourseId ? { lastUnfinishedCourseId } : {}),
    recent: recent.map(({ courseId, title, state, progress, added, lastActivityAt }) => ({
      id: courseId,
      title,
      at: lastActivityAt,
      percent: state === 'completed' ? null : percentSoFar(progress),
      ...(added ? { added } : {}),
    })),
  };
}

/** The skills of a profile. The API holds a level and a target for each, and no scores yet. */
export const skillsOf = ({ skills }: Pick<LearnerProfile, 'skills'>): SkillProgress[] =>
  skills.map(({ skillId, name, level, target }) => ({
    id: skillId,
    title: name,
    level: level ?? null,
    target: target ?? null,
    practice: null,
  }));

type SkillCourse = MySkillCourses['courses'][number];

function progressText({ state, completedOn }: SkillCourse): string {
  if (completedOn !== null) {
    return `Completed ${day.format(new Date(completedOn))}`;
  }
  return state === 'in_progress' ? 'In progress' : 'Not started';
}

const toItem = (course: SkillCourse): UpskillItem => ({
  id: course.id,
  title: course.title,
  text: progressText(course),
  href: coursePath(course.id),
  action: ACTION[course.state],
});

/** A plan stays when the job of the person no longer asks for the skill. */
const skillOfPlan = ({ skill, level }: SkillPlan) => ({
  id: skill.id,
  title: skill.name,
  level,
  target: null,
});

/** One skill of a profile with the person's courses for it. A finished one changes no level. */
export function upskillOf(
  profile: Pick<LearnerProfile, 'skills'>,
  skillId: string,
  courses: readonly SkillCourse[] = [],
  plan?: SkillPlan | null,
): Upskill | undefined {
  const skill =
    skillsOf(profile).find(({ id }) => id === skillId) ?? (plan ? skillOfPlan(plan) : undefined);
  if (skill === undefined) {
    return undefined;
  }
  const { id, title, level, target } = skill;
  return {
    id,
    title,
    standing: { level, target },
    plan,
    courses: courses.map(toItem),
    coaches: [],
    roleplays: [],
    assessments: [],
  };
}
