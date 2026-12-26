import 'server-only';
import { Reminders, type RemindersBody } from '@open-lms/contracts';
import { callAdminApi, type ApiResult } from './admin-call';

const PATH = '/admin/reminders';

/** Whether and when learners are reminded of a due date, and whether any email can go out. */
export const fetchReminders = (): Promise<ApiResult<Reminders>> =>
  callAdminApi({ path: PATH, shape: Reminders });

export const changeReminders = (body: RemindersBody): Promise<ApiResult<Reminders>> =>
  callAdminApi({ method: 'PUT', path: PATH, body, shape: Reminders });
