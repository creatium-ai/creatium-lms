import 'server-only';
import { fetchGradeSettings } from '../../../../_api/course-grades';
import { changeGrades } from './actions';
import { GradeSettings } from './GradeSettings';

/** The grade settings in a course's Details, for someone who may change the course. */
export async function loadGradesCard(courseId: string) {
  const result = await fetchGradeSettings(courseId);
  return result.ok ? (
    <GradeSettings key={courseId} courseId={courseId} initial={result.data} save={changeGrades} />
  ) : null;
}
