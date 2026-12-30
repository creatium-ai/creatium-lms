import { sql } from 'drizzle-orm';
import { columns } from '../move/types.js';
import * as schema from '../schema.js';
import { cleanLive, cleanLogRecord, cleanRecord, cleanStatement } from './clean.js';
import { cleanDocument } from './clean-document.js';
import { ofAttempt } from './learning-tables.js';
import { courseTitle, groupName, namedInLog, teamName } from './names.js';
import { own } from './person-tables.js';
import { type GivenTable, type PersonKey } from './types.js';

const FILE = 'lesson-data';
const ofRegistration = (person: PersonKey) =>
  sql`registration_id in (select id from cmi5_registrations where ${ofAttempt(person)})`;

/** What lessons saved about a person, and what the log says of them. */
export const SAVED_TABLES: readonly GivenTable[] = [
  {
    table: schema.scormAttempts,
    time: schema.scormAttempts.openedAt,
    file: FILE,
    as: 'scorm',
    why: 'what SCORM lessons saved about them',
    gives: columns(
      'attempt_id opened_at live finished seconds_before unreported_seconds success score_raw score_scaled',
    ),
    leaves: columns('organisation_id package_id launch_id base page applied'),
    // Until a lesson saves for the first time, it goes on with what it was given.
    reads: { live: sql`coalesce(live, base)` },
    whose: ofAttempt,
    clean: cleanLive,
    large: 1,
  },
  {
    table: schema.cmi5Registrations,
    time: schema.cmi5Registrations.createdAt,
    file: FILE,
    as: 'cmi5',
    why: 'what is known of their cmi5 lessons',
    gives: columns('attempt_id record created_at'),
    leaves: columns('id organisation_id package_id'),
    whose: ofAttempt,
    clean: cleanRecord,
    large: 1,
  },
  {
    table: schema.xapiStatements,
    time: schema.xapiStatements.storedAt,
    file: FILE,
    as: 'statements',
    why: 'what lessons reported that they did',
    gives: columns('statement stored_at'),
    leaves: columns('organisation_id id registration_id'),
    whose: ofRegistration,
    clean: cleanStatement,
    // Smaller than what a lesson saves of its state, and there can be thousands.
    large: 10,
  },
  {
    table: schema.xapiDocuments,
    time: schema.xapiDocuments.updatedAt,
    file: FILE,
    as: 'documents',
    why: 'what cmi5 lessons saved about them',
    gives: columns('document_id content content_type updated_at'),
    leaves: columns('id user_id registration_id etag'),
    reads: { content: sql`encode(content, 'base64')` },
    whose: own,
    clean: cleanDocument,
    large: 1,
  },
  {
    table: schema.auditEvents,
    time: schema.auditEvents.createdAt,
    file: 'log',
    as: 'log',
    why: 'changes to their account and connected services, and when',
    gives: columns('action details created_at'),
    // `via` is an assistant, and none can change an account or a connected service.
    leaves: columns('id organisation_id actor_id actor_type target_type target_id request_id via'),
    reads: {
      by: sql`case when actor_type = 'scim_token' then 'the company directory'
        when actor_id is null then 'the LMS'
        when actor_id = target_id or target_type = 'connector' then 'the person'
        else 'an admin' end`,
      course: namedInLog('courseId', 'course', courseTitle),
      group: namedInLog('groupId', 'group', groupName),
      team: namedInLog('unitId', 'unit', teamName),
    },
    // The connection itself is gone by the time a disconnect is recorded.
    whose: ({ userId }) => sql`(target_type = 'person' and target_id = ${userId})
      or (target_type = 'connector' and actor_type = 'person' and actor_id = ${userId}
        and action in ('connector.own_connected', 'connector.own_disconnected'))`,
    clean: cleanLogRecord,
  },
];
