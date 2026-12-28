'use server';

import { Skill, SkillNameBody } from '@open-lms/contracts';
import { callAdminApi, type ApiResult } from '../../../../_api/admin-call';

export async function saveSkillAction(id: unknown, name: unknown): Promise<ApiResult<Skill>> {
  const input = SkillNameBody.safeParse({ name });
  const key = Skill.shape.id.nullable().safeParse(id);
  if (!input.success || !key.success) {
    return { ok: false, kind: 'invalid', paths: ['body.name'] };
  }
  return callAdminApi({
    method: key.data ? 'PATCH' : 'POST',
    path: key.data ? `/skills/${key.data}` : '/skills',
    body: input.data,
    shape: Skill,
  });
}
