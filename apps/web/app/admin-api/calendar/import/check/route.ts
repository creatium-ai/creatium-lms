import type { CalendarImportCheck } from '@open-lms/contracts';
import { forwardCalendarCheck } from '../../../../_api/calendar-import';
import { adminRoute } from '../../../admin-route';

export const PUT = adminRoute<CalendarImportCheck>(
  (_input, request) => forwardCalendarCheck(request),
  { paths: true },
);
