import {
  CALENDAR_MEDIA_TYPE,
  CalendarImportCheck,
  CalendarImportDone,
  type CalendarAudience,
} from '@open-lms/contracts';
import { ownZone } from '../../../../_ui/session-time';
import { sender } from '../../people/_import/send';

const IMPORT = '/admin-api/calendar/import';

/** Asks what the file would do. Times that say no zone are in the one of this browser. */
export const sendCheck = (bytes: Blob, signal: AbortSignal) => {
  const query = new URLSearchParams({ timeZone: ownZone() });
  const url = `${IMPORT}/check?${query}`;
  return sender(url, CalendarImportCheck, CALENDAR_MEDIA_TYPE)(bytes, signal);
};

/** Sends the same file again, to do what the check with this key showed. */
export const sendImport = (
  bytes: Blob,
  signal: AbortSignal,
  { seen, audience }: { seen: string; audience?: CalendarAudience },
) => {
  const query = new URLSearchParams({
    ...{ timeZone: ownZone(), seen },
    ...(audience && { audience: JSON.stringify(audience) }),
  });
  return sender(`${IMPORT}?${query}`, CalendarImportDone, CALENDAR_MEDIA_TYPE)(bytes, signal);
};
