// An event as the mock keeps it, for the list and for the import of a file.
import type { CalendarAudience, CalendarEvent } from '@open-lms/contracts';

export type Kept = CalendarEvent & { sent: string };

const named = (id: string) => ({ id, name: 'Chosen here' });

export function audienceOf(audience: CalendarAudience): CalendarEvent['audience'] {
  if (audience.kind === 'everyone') {
    return audience;
  }
  return audience.kind === 'course'
    ? { kind: audience.kind, course: named(audience.courseId) }
    : {
        kind: audience.kind,
        groups: audience.groupIds.map(named),
        units: audience.unitIds.map(named),
      };
}
