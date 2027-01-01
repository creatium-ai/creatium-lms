import 'server-only';
import { MySkillCourses, MySkillParams } from '@open-lms/contracts';
import { callApi, type ApiResult } from './call';

/** The signed-in person's courses for one skill. None for an address that is no skill's. */
export async function readMySkillCourses(skillId: string): Promise<ApiResult<MySkillCourses>> {
  const params = MySkillParams.safeParse({ skillId });
  return params.success
    ? callApi({
        method: 'GET',
        path: `/me/skills/${params.data.skillId}/courses`,
        shape: MySkillCourses,
      })
    : { ok: true, data: { courses: [] } };
}
