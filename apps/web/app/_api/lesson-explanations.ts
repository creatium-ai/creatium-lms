import 'server-only';
import { LessonExplanations } from '@open-lms/contracts';
import { callAdminApi, type ApiResult, type ApiSession } from './admin-call';

const PATH = '/admin/lesson-explanations';
const shape = LessonExplanations;
type Answer = Promise<ApiResult<LessonExplanations>>;

export const fetchLessonExplanations = (session?: ApiSession): Answer =>
  callAdminApi({ path: PATH, shape }, session);

export const saveLessonExplanations = (forLearners: boolean, session?: ApiSession): Answer =>
  callAdminApi({ method: 'PUT', path: PATH, body: { forLearners }, shape }, session);
