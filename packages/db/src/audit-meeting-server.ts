import { oneOf } from './audit-roles.js';

const FIELDS = ['address', 'secret'] as const;
export type MeetingServerField = (typeof FIELDS)[number];

/** What kind of thing changed of the meeting server. Never a value, and never the secret. */
export interface MeetingServerAudit {
  'meeting_server.saved': { changed: MeetingServerField[] };
  'meeting_server.removed': Record<string, never>;
}

export const MEETING_SERVER_DETAILS = {
  'meeting_server.saved': ({ changed }: MeetingServerAudit['meeting_server.saved']) => ({
    changed: changed.map((field) => oneOf(FIELDS, field, 'a changed field')),
  }),
  'meeting_server.removed': (): Record<string, never> => ({}),
};

// The organisation has one server, so the record is about the organisation.
export const MEETING_SERVER_TARGETS: Record<keyof MeetingServerAudit, string> = {
  'meeting_server.saved': 'organisation',
  'meeting_server.removed': 'organisation',
};
