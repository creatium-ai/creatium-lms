import 'server-only';
import { fetchCourseSkills } from '../../../../_api/course-skills';
import { assessmentSkills } from '../_form/assessment-skills';
import { changeCourseSkills } from './actions';
import { CourseSkills } from './CourseSkills';

/** The skills in a course's Details. Nothing in a company that has no skills to choose from. */
export async function loadSkillsCard(courseId: string) {
  const [chosen, skills] = await Promise.all([fetchCourseSkills(courseId), assessmentSkills()]);
  return chosen.ok && skills?.length ? (
    <CourseSkills
      key={`skills-${courseId}`}
      courseId={courseId}
      skills={skills}
      initial={chosen.data.skillIds}
      save={changeCourseSkills}
    />
  ) : null;
}
