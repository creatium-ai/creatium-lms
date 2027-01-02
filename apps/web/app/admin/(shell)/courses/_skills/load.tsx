import 'server-only';
import { fetchCourseSkills } from '../../../../_api/course-skills';
import { assessmentSkills } from '../_form/assessment-skills';
import { changeCourseSkills } from './actions';
import { CourseSkills, SkillsFailed } from './CourseSkills';

/** The skills in a course's Details. Nothing in a company that has no skills to choose from. */
export async function loadSkillsCard(courseId: string) {
  const [chosen, skills] = await Promise.all([fetchCourseSkills(courseId), assessmentSkills()]);
  if (skills?.length === 0) {
    return null;
  }
  return chosen.ok && skills ? (
    <CourseSkills
      key={`skills-${courseId}`}
      courseId={courseId}
      skills={skills}
      initial={chosen.data.skillIds}
      save={changeCourseSkills}
    />
  ) : (
    <SkillsFailed key={`skills-${courseId}`} />
  );
}
