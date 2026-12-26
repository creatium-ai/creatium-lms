import { sql } from 'drizzle-orm';
import { columns } from '../move/types.js';
import * as schema from '../schema.js';
import { cleanDocument, cleanLive, cleanLogRecord, cleanRecord, cleanStatement } from './clean.js';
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
    large: true,
  },
  {
    table: schema.cmi5Registrations,
    file: FILE,
    as: 'cmi5',
    why: 'what is known of their cmi5 lessons',
    gives: columns('attempt_id record created_at'),
    leaves: columns('id organisation_id package_id'),
    whose: ofAttempt,
    clean: cleanRecord,
    large: true,
  },
  {
    table: schema.xapiStatements,
    file: FILE,
    as: 'statements',
    why: 'what lessons reported that they did',
    gives: columns('statement stored_at'),
    leaves: columns('organisation_id id registration_id'),
    whose: ofRegistration,
    clean: cleanStatement,
  },
  {
    table: schema.xapiDocuments,
    file: FILE,
    as: 'documents',
    why: 'what cmi5 lessons saved about them',
    gives: columns('document_id content content_type updated_at'),
    leaves: columns('id user_id registration_id etag'),
    reads: { content: sql`encode(content, 'base64')` },
    whose: own,
    clean: cleanDocument,
    large: true,
  },
  {
    table: schema.auditEvents,
    file: 'log',
    as: 'log',
    why: 'what was changed about them, and when',
    gives: columns('action details created_at'),
    leaves: columns('id organisation_id actor_id actor_type target_type target_id request_id'),
    reads: {
      by: sql`case when actor_type = 'scim_token' then 'the company directory'
        when actor_id is null then 'the LMS' when actor_id = target_id then 'the person'
        else 'an admin' end`,
      course: namedInLog('courseId', 'course', courseTitle),
      group: namedInLog('groupId', 'group', groupName),
      team: namedInLog('unitId', 'unit', teamName),
    },
    // Only what was done to them. What they did to others is about those others.
    whose: ({ userId }) => sql`target_type = 'person' and target_id = ${userId}`,
    clean: cleanLogRecord,
  },
];
