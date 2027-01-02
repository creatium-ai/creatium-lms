import type { CalendarImportDone } from '@open-lms/contracts';
import { forwardCalendarImport } from '../../../_api/calendar-import';
import { adminRoute } from '../../admin-route';

export const PUT = adminRoute<CalendarImportDone>(
  (_input, request) => forwardCalendarImport(request),
  { paths: true },
);
