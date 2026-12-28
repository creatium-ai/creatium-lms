import type { LearnerProfile, MyLearningSummary } from '@open-lms/contracts';
import { percentSoFar } from '../../admin/_ui/percent';
import type { CourseTotals, SkillProgress, Upskill } from './model';

const monthName = new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' });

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
    recent: recent.map(({ courseId, title, state, progress, added, ...activity }) => ({
      id: courseId,
      title,
      at: activity.completedDay ?? activity.lastActivityAt,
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

/** One skill of a profile. Nothing in the API says yet which courses or practice help with it. */
export function upskillOf(
  profile: Pick<LearnerProfile, 'skills'>,
  skillId: string,
): Upskill | undefined {
  const skill = skillsOf(profile).find(({ id }) => id === skillId);
  if (skill === undefined) {
    return undefined;
  }
  const { id, title, level, target } = skill;
  return {
    id,
    title,
    standing: { level, target },
    courses: [],
    coaches: [],
    roleplays: [],
    assessments: [],
  };
}
