import { randomUUID } from 'node:crypto';
import { eq, getTableName, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  sqlStateOf,
  SQLSTATE,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { anyone, seedEveryTable, tokenFor } from '../../__tests__/every-table-seeds.js';
import { recordAudit } from '../../audit.js';
import { deactivatePerson } from '../../people/index.js';
import * as schema from '../../schema.js';
import { createScimToken } from '../../scim-tokens.js';
import { SAMPLE_ORGANISATION_ID, sampleId } from '../ids.js';
import { loadSampleData } from '../load.js';
import { removeSampleData } from '../remove.js';
import { SECTIONS } from '../sections.js';

const TODAY = new Date('2026-12-21T00:00:00Z');
const FIFTY = { people: 50, today: TODAY };

let t: OpenTestDb;

beforeAll(async () => {
  t = await openTestDb();
});

afterAll(async () => {
  await t.close();
});

beforeEach(async () => {
  await removeSampleData(t.db, { force: true });
});

// Every table that belongs to an organisation, asked of the database itself, so a table added
// later is checked without anyone remembering to list it here.
async function organisationTables(): Promise<string[]> {
  const found = await t.db.execute<{ table_name: string }>(sql`
    select table_name from information_schema.columns
    where table_schema = 'public' and column_name = 'organisation_id'
    order by table_name`);
  return found.rows.map((row) => row.table_name);
}

async function rowsOfSample(table: string): Promise<number> {
  const found = await t.db.execute<{ n: number }>(sql`
    select count(*)::int as n from ${sql.identifier(table)}
    where organisation_id = ${SAMPLE_ORGANISATION_ID}`);
  return found.rows[0].n;
}

// The whole database as text: one line for every row of every table, in a fixed order.
async function snapshot(): Promise<string> {
  const tables = await t.db.execute<{ table_name: string }>(sql`
    select table_name from information_schema.tables
    where table_schema = 'public' and table_type = 'BASE TABLE' order by table_name`);
  const lines: string[] = [];
  for (const { table_name: table } of tables.rows) {
    const rows = await t.db.execute(
      sql`select row_to_json(x)::text as row from ${sql.identifier(table)} x order by 1`,
    );
    lines.push(...rows.rows.map((row) => `${table} ${row.row as string}`));
  }
  return lines.join('\n');
}

describe('loading', () => {
  it('accounts for every table without an organization column', async () => {
    await loadSampleData(t.db, FIFTY);
    const owned = new Set(await organisationTables());
    const { rows } = await t.db.execute<{ table_name: string }>(sql`
      select table_name from information_schema.tables
      where table_schema = 'public' and table_type = 'BASE TABLE' order by table_name`);
    const stored: Record<string, number> = {};
    for (const { table_name: table } of rows) {
      if (!owned.has(table)) {
        const { rows: counts } = await t.db.execute<{ n: number }>(
          sql`select count(*)::int as n from ${sql.identifier(table)}`,
        );
        stored[table] = counts[0].n;
      }
    }
    expect(stored).toEqual({
      // Loading sample data does not start a background worker.
      background_jobs: 0,
      cmi5_launches: 0,
      cmi5_package_files: 0,
      company_sign_up_wrong_codes: 0,
      google_accounts: 0,
      lti_assertions: 0,
      lti_platform_keys: 0,
      mail_queue_look: 0,
      mail_queue_turn: 0,
      mail_settings: 0,
      mail_test_attempts: 0,
      organisations: 1,
      scorm_launches: 0,
      scorm_package_files: 0,
      xapi_documents: 0,
    });
  });

  it('writes the organisation under its fixed id, dated before everything in it', async () => {
    await loadSampleData(t.db, FIFTY);

    const [org] = await t.db
      .select()
      .from(schema.organisations)
      .where(eq(schema.organisations.id, SAMPLE_ORGANISATION_ID));
    expect(org.name).toBe('Sample organization');
    expect(org.createdAt).toEqual(new Date('2026-05-25T09:00:00Z'));
    expect(await t.db.select().from(schema.organisationSetups)).toEqual([
      {
        organisationId: SAMPLE_ORGANISATION_ID,
        completedAt: new Date('2026-05-26T09:00:00Z'),
        version: 1,
        signIn: null,
        people: null,
        content: null,
      },
    ]);
  });

  it('writes exactly these rows for 50 people, which every constraint accepts', async () => {
    const result = await loadSampleData(t.db, FIFTY);

    expect(result).toEqual({
      loaded: true,
      counts: {
        people: 50,
        units: 13,
        'unit members': 48,
        roles: 20,
        groups: 6,
        'group members': 39,
        courses: 8,
        'courses of modules': 1,
        'course modules': 3,
        'course items': 6,
        enrolments: 147,
        skills: 9,
        'job roles': 7,
        'skill targets': 17,
        'learner profiles': 42,
        'skill levels': 120,
        'consent answers': 73,
        consents: 58,
        'completed setup': 1,
      },
    });
  });

  it('says what it wrote, and the database agrees table by table', async () => {
    const result = await loadSampleData(t.db, FIFTY);
    const counts = result.loaded ? result.counts : {};
    const stored: Record<string, number> = {};
    for (const table of await organisationTables()) {
      stored[table] = await rowsOfSample(table);
    }

    expect(stored).toEqual({
      // None: nobody has opened a course through the API.
      attempts: 0,
      // None: nobody has picked one.
      active_courses: 0,
      // None: no course of the sample plays an uploaded file.
      videos: 0,
      video_playback_grants: 0,
      video_captions: 0,
      // None: a load is not something someone did.
      audit_events: 0,
      // None: a token is the digest of a secret, and an invented one would be a credential.
      scim_tokens: 0,
      // None: a service is a company's own, set up at the sign-in server.
      sign_in_services: 0,
      vouched_accounts: 0,
      // None: a connection needs a company's own key.
      connector_connections: 0,
      connector_records: 0,
      connector_apps: 0,
      connector_sign_ins: 0,
      // None: a key belongs to one company.
      ai_provider_keys: 0,
      creatium_keys: 0,
      creatium_courses: 0,
      meeting_servers: 0,
      // None: a package is files in the store, and the sample writes only to the database.
      scorm_packages: 0,
      package_leftovers: 0,
      scorm_attempts: 0,
      cmi5_packages: 0,
      cmi5_registrations: 0,
      xapi_statements: 0,
      consent_events: counts['consent answers'],
      // None: an invented mapping would hand out roles at sign-in.
      group_role_mappings: 0,
      groups: counts.groups,
      group_members: counts['group members'],
      consents: counts.consents,
      // Nothing yet: the items a policy is for get their table later.
      context_policies: 0,
      courses: counts.courses + counts['courses of modules'],
      course_modules: counts['course modules'],
      course_items: counts['course items'],
      // None yet: an author adds what the organisation has.
      library_items: 0,
      questions: 0,
      // None, as for library items: an author writes a page in the LMS.
      lesson_files: 0,
      lesson_pages: 0,
      lesson_page_versions: 0,
      lesson_pictures: 0,
      enrolments: counts.enrolments,
      category_rules: 0,
      enrolment_rules: 0,
      enrolment_rule_coverage: 0,
      // A view: who the rules cover.
      enrolment_rule_matches: 0,
      // Kept by triggers: one row for an organisation whose people or groups ever changed.
      enrolment_rule_versions: 1,
      job_roles: counts['job roles'],
      // None, as for attempts: it notes when someone last learned.
      learner_activity: 0,
      // None, as for attempts.
      learning_events: 0,
      // None, as for attempts.
      launch_results: 0,
      question_tries: 0,
      collection_entries: 0,
      // None: nobody marks a lesson by hand here.
      lesson_marks: 0,
      hand_ins: 0,
      grade_corrections: 0,
      hand_in_files: 0,
      peer_reviews: 0,
      // None: without a row the organisation has the theme's own look.
      learner_backgrounds: 0,
      sign_in_pictures: 0,
      admin_home_pictures: 0,
      brand_icons: 0,
      brand_logos: 0,
      course_announcements: 0,
      course_wikis: 0,
      course_catalog_settings: 0,
      course_requests: 0,
      // None: a course takes suggestions once its author says so.
      course_glossaries: 0,
      course_terms: 0,
      course_pictures: 0,
      course_groups: 0,
      course_group_members: 0,
      course_group_sets: 0,
      course_group_set_groups: 0,
      // None yet: a course asks for feedback once its author says so.
      course_surveys: 0,
      // None: a course gives a certificate once its author says so.
      course_certificate_settings: 0,
      course_certificates: 0,
      course_renewals: 0,
      survey_asked: 0,
      survey_answers: 0,
      // None, as for attempts.
      poll_answers: 0,
      learner_notes: 0,
      community_settings: 0,
      community_courses: 0,
      community_posts: 0,
      community_reports: 0,
      course_picture_settings: 0,
      made_pictures: 0,
      ai_coaches: 0,
      brand_looks: 0,
      learning_paths: 0,
      learning_path_courses: 0,
      learning_path_assignments: 0,
      learning_path_coverage: 0,
      learning_path_learners: 0,
      // A view: who the assignments cover.
      learning_path_assignment_matches: 0,
      learner_profiles: counts['learner profiles'],
      learner_skill_levels: counts['skill levels'],
      // None: a tool is an outside service, and an invented one would open nothing.
      lti_tools: 0,
      lti_addons: 0,
      lti_launches: 0,
      lti_choices: 0,
      lti_line_items: 0,
      lti_results: 0,
      lti_earlier_results: 0,
      lti_access_tokens: 0,
      lti_subjects: 0,
      lti_shared_courses: 0,
      lti_shared_people: 0,
      lti_shared_visits: 0,
      // None: the sample sends nobody an email.
      course_email_settings: 0,
      due_reminder_settings: 0,
      session_dates: 0,
      session_sign_ups: 0,
      course_backup_settings: 0,
      course_backups: 0,
      course_backup_checks: 0,
      calendar_events: 0,
      calendar_event_audience: 0,
      badges: 0,
      badge_goals: 0,
      badge_awards: 0,
      company_policies: 0,
      company_policy_versions: 0,
      company_policy_acceptances: 0,
      saved_reports: 0,
      report_schedules: 0,
      notifications: 0,
      notification_group_members: 0,
      notification_groups: 0,
      notification_people: 0,
      notification_receipts: 0,
      push_devices: 0,
      muted_notices: 0,
      mail_queue: 0,
      // None: no other system is told anything.
      webhooks: 0,
      webhook_subjects: 0,
      webhook_deliveries: 0,
      pending_import_codes: 0,
      // None: an organisation without a row has the defaults.
      mcp_settings: 0,
      message_conversations: 0,
      message_opt_outs: 0,
      message_reports: 0,
      message_settings: 0,
      messages: 0,
      // Kept by triggers: a row for each unit and each unit above it, itself included.
      org_unit_ancestors: 26,
      org_unit_tree_versions: 1,
      org_unit_members: counts['unit members'],
      org_units: counts.units,
      organisation_setups: counts['completed setup'],
      // None: no lesson of the sample opens an outside tool.
      assessment_skills: 0,
      // None: people bring their own certificates from elsewhere.
      prior_learning: 0,
      prior_learning_files: 0,
      // None: a course supports the skills its author says.
      course_skills: 0,
      // None: a person and who reviews them agree on a plan themselves.
      skill_plans: 0,
      skill_plan_entries: 0,
      // None: a field is what a company wants to know besides what the LMS keeps itself.
      own_fields: 0,
      own_field_options: 0,
      person_field_values: 0,
      // None: the sample says nobody reports to anybody, and nobody's first day.
      work_details: 0,
      // The sample is loaded directly, without a public sign-up or an emailed code.
      company_sign_ups: 0,
      company_registrations: 0,
      company_join_requests: 0,
      company_arrivals: 0,
      company_moves: 0,
      // None: an invite ends in a link someone could open.
      person_invites: 0,
      calendar_links: 0,
      role_assignments: counts.roles,
      role_skill_targets: counts['skill targets'],
      skills: counts.skills,
      users: counts.people,
    });
  });

  it('stores the dates it was given, not the time it ran', async () => {
    await loadSampleData(t.db, FIFTY);

    const people = await t.db
      .select()
      .from(schema.users)
      .where(eq(schema.users.organisationId, SAMPLE_ORGANISATION_ID));
    const latest = Math.max(
      ...people.flatMap((p) => [p.createdAt.getTime(), p.updatedAt.getTime()]),
    );
    expect(latest).toBeLessThan(TODAY.getTime());
  });

  it('gives the same database every time', async () => {
    await loadSampleData(t.db, FIFTY);
    const first = await snapshot();
    await removeSampleData(t.db);

    await loadSampleData(t.db, FIFTY);

    expect(await snapshot()).toBe(first);
  });

  it.each([49, 0, -1, 50.5, Number.NaN, 1_000_001])(
    'refuses %d people before it touches the database',
    async (people) => {
      // Not the real one: with the limit gone it would be written to for hours.
      const untouched = { transaction: () => Promise.reject(new Error('reached the database')) };

      await expect(loadSampleData(untouched as never, { people, today: TODAY })).rejects.toThrow(
        'people must be a whole number from 50 to 1000000',
      );
    },
  );

  it('refuses a today that is not a date', async () => {
    await expect(loadSampleData(t.db, { people: 50, today: new Date('nonsense') })).rejects.toThrow(
      'today is not a date',
    );
  });
});

describe('loading twice', () => {
  it('changes nothing the second time and says how many people are there', async () => {
    await loadSampleData(t.db, FIFTY);
    const before = await snapshot();

    const again = await loadSampleData(t.db, FIFTY);

    expect(again).toEqual({ loaded: false, people: 50 });
    expect(await snapshot()).toBe(before);
  });

  it('changes nothing when asked for a different number or day', async () => {
    await loadSampleData(t.db, FIFTY);
    const before = await snapshot();

    const again = await loadSampleData(t.db, {
      people: 80,
      today: new Date('2027-01-01T00:00:00Z'),
    });

    expect(again).toEqual({ loaded: false, people: 50 });
    expect(await snapshot()).toBe(before);
  });

  it('keeps what happened since, such as a first sign-in', async () => {
    await loadSampleData(t.db, FIFTY);
    await t.db
      .update(schema.users)
      .set({ externalId: 'real-subject', status: 'active' })
      .where(eq(schema.users.id, sampleId('person', 0)));

    await loadSampleData(t.db, FIFTY);

    const [admin] = await t.db
      .select()
      .from(schema.users)
      .where(eq(schema.users.id, sampleId('person', 0)));
    expect([admin.externalId, admin.status]).toEqual(['real-subject', 'active']);
  });
});

describe('a load that fails part way', () => {
  it('leaves nothing behind when the very first people cannot be written', async () => {
    // A stranger's row already has the id the sample would give its seventh person.
    const org = await seedOrganisation(t.db);
    await seedPerson(t.db, org, { id: sampleId('person', 7) });

    expect(await sqlStateOf(loadSampleData(t.db, FIFTY))).toBe(SQLSTATE.unique);

    expect(await rowsOfSample('users')).toBe(0);
    await t.db.delete(schema.organisations).where(eq(schema.organisations.id, org));
  });

  it('leaves nothing behind when the last table of all cannot be written', async () => {
    const own = await openTestDb();
    const last = getTableName(SECTIONS[SECTIONS.length - 1].table);
    await own.db.execute(sql`
      create function refuse() returns trigger language plpgsql as
      $$ begin raise exception 'refused' using errcode = 'P0001'; end $$`);
    await own.db.execute(
      sql`create trigger refuse before insert on ${sql.identifier(last)} execute function refuse()`,
    );

    expect(await sqlStateOf(loadSampleData(own.db, FIFTY))).toBe('P0001');

    const tables = await own.db.execute<{ table_name: string }>(sql`
      select table_name from information_schema.tables
      where table_schema = 'public' and table_type = 'BASE TABLE'`);
    for (const { table_name: table } of tables.rows) {
      const found = await own.db.execute(sql`select 1 from ${sql.identifier(table)} limit 1`);
      expect([table, found.rows.length]).toEqual([table, 0]);
    }
    await own.close();
  });
});

describe('another organisation', () => {
  // Every row the sample writes carries the sample organisation's id, which starts with this.
  const withoutSample = (whole: string): string =>
    whole
      .split('\n')
      .filter((line) => !line.includes('5eed5eed-'))
      .join('\n');

  it('is byte for byte the same while the sample is there and after it is removed', async () => {
    const other = await seedEveryTable(t.db);
    const before = await snapshot();

    await loadSampleData(t.db, FIFTY);
    const during = await snapshot();
    await removeSampleData(t.db);

    expect(during).not.toBe(before);
    expect(withoutSample(during)).toBe(before);
    expect(await snapshot()).toBe(before);
    expect(before).toContain(other);
    await t.db.delete(schema.organisations).where(eq(schema.organisations.id, other));
  });

  it('has a row in every table that belongs to an organisation, so each one is checked', async () => {
    const other = await seedEveryTable(t.db);

    for (const table of await organisationTables()) {
      const found = await t.db.execute<{ n: number }>(
        sql`select count(*)::int as n from ${sql.identifier(table)} where organisation_id = ${other}`,
      );
      expect([table, found.rows[0].n > 0]).toEqual([table, true]);
    }
    await t.db.delete(schema.organisations).where(eq(schema.organisations.id, other));
  });
});

describe('removing', () => {
  it('deletes the organisation and says how many people went', async () => {
    await loadSampleData(t.db, FIFTY);

    expect(await removeSampleData(t.db)).toEqual({ removed: true, people: 50 });
  });

  it('leaves no row of the sample organisation in any table', async () => {
    await loadSampleData(t.db, FIFTY);

    await removeSampleData(t.db);

    const tables = await organisationTables();
    expect(tables.length).toBeGreaterThanOrEqual(14);
    for (const table of tables) {
      expect([table, await rowsOfSample(table)]).toEqual([table, 0]);
    }
  });

  it('does nothing when there is no sample organisation', async () => {
    const before = await snapshot();

    expect(await removeSampleData(t.db)).toEqual({ removed: false, reason: 'not-loaded' });
    expect(await snapshot()).toBe(before);
  });

  it('removes people who have signed in since and what they did', async () => {
    await loadSampleData(t.db, FIFTY);
    await t.db
      .update(schema.users)
      .set({ externalId: 'real-subject', status: 'active' })
      .where(eq(schema.users.id, sampleId('person', 5)));

    expect(await removeSampleData(t.db)).toEqual({ removed: true, people: 50 });
  });
});

describe('removing when someone has added rows of their own to the sample organisation', () => {
  const addStranger = () =>
    seedPerson(t.db, SAMPLE_ORGANISATION_ID, { email: 'owner@example.test' });

  it('stops and says which tables hold them', async () => {
    await loadSampleData(t.db, FIFTY);
    const stranger = await addStranger();
    await t.db
      .insert(schema.courses)
      .values({ organisationId: SAMPLE_ORGANISATION_ID, title: 'Made by the owner' });
    await t.db.insert(schema.orgUnitMembers).values({
      organisationId: SAMPLE_ORGANISATION_ID,
      orgUnitId: sampleId('unit', 0),
      userId: stranger,
    });
    const before = await snapshot();

    const result = await removeSampleData(t.db);

    expect(result).toEqual({
      removed: false,
      reason: 'has-other-rows',
      added: { users: 1, courses: 1, org_unit_members: 1 },
    });
    expect(await snapshot()).toBe(before);
  });

  it('counts what a sample person did when the row has an id of its own', async () => {
    await loadSampleData(t.db, FIFTY);
    await t.db.insert(schema.enrolments).values({
      organisationId: SAMPLE_ORGANISATION_ID,
      userId: sampleId('person', 9),
      courseId: sampleId('course', 0),
    });

    expect(await removeSampleData(t.db)).toMatchObject({ added: { enrolments: 1 } });
    await removeSampleData(t.db, { force: true });
  });

  it('does not count a link the owner made between two sample rows', async () => {
    await loadSampleData(t.db, FIFTY);
    await t.db.insert(schema.orgUnitMembers).values({
      organisationId: SAMPLE_ORGANISATION_ID,
      orgUnitId: sampleId('unit', 5),
      userId: sampleId('person', 0),
    });

    expect(await removeSampleData(t.db)).toEqual({ removed: true, people: 50 });
  });

  it('removes them too when forced', async () => {
    await loadSampleData(t.db, FIFTY);
    await addStranger();

    expect(await removeSampleData(t.db, { force: true })).toEqual({ removed: true, people: 51 });
    expect(await rowsOfSample('users')).toBe(0);
  });
});

describe('audit records', () => {
  const admin = {
    id: sampleId('person', 0),
    organisationId: SAMPLE_ORGANISATION_ID,
    requestId: 'r1',
  };
  const deactivateNine = () => deactivatePerson(t.db, admin, anyone, sampleId('person', 9));

  it('are not written by a load: nobody did what the sample shows', async () => {
    await loadSampleData(t.db, FIFTY);

    expect(await rowsOfSample('audit_events')).toBe(0);
  });

  it('written by a change to a sample person, stop the removal and are listed', async () => {
    await loadSampleData(t.db, FIFTY);
    expect(await deactivateNine()).toMatchObject({ ok: true });
    const before = await snapshot();

    expect(await removeSampleData(t.db)).toEqual({
      removed: false,
      reason: 'has-other-rows',
      added: { audit_events: 1 },
    });
    expect(await snapshot()).toBe(before);
  });

  it('go with the organisation when forced, and those of another organisation stay', async () => {
    const other = await seedEveryTable(t.db);
    await loadSampleData(t.db, FIFTY);
    await deactivateNine();
    const theirs = () =>
      t.db.select().from(schema.auditEvents).where(eq(schema.auditEvents.organisationId, other));
    const before = await theirs();

    expect(await removeSampleData(t.db, { force: true })).toEqual({ removed: true, people: 50 });
    expect(await rowsOfSample('audit_events')).toBe(0);
    expect(await theirs()).toEqual(before);
    // Its person was added, its SCORM and cmi5 packages uploaded, and its SCIM token made.
    expect(before).toHaveLength(4);
  });

  it('of a change the directory made, under a SCIM token, count the same', async () => {
    await loadSampleData(t.db, FIFTY);
    const token = { type: 'scim_token' as const, id: randomUUID() };
    await t.db.transaction((tx) =>
      recordAudit(
        tx,
        { ...token, organisationId: SAMPLE_ORGANISATION_ID, requestId: 'r2' },
        { action: 'person.deactivated', targetId: sampleId('person', 22), details: {} },
      ),
    );

    expect(await removeSampleData(t.db)).toMatchObject({ added: { audit_events: 1 } });
    expect(await removeSampleData(t.db, { force: true })).toMatchObject({ removed: true });
    expect(await rowsOfSample('audit_events')).toBe(0);
  });

  it('cannot be deleted one by one, so removing is the only way they go', async () => {
    await loadSampleData(t.db, FIFTY);
    await deactivateNine();

    const deleted = t.db
      .delete(schema.auditEvents)
      .where(eq(schema.auditEvents.organisationId, SAMPLE_ORGANISATION_ID));

    await expect(deleted).rejects.toThrow();
    expect(await rowsOfSample('audit_events')).toBe(1);
  });
});

describe('SCIM tokens', () => {
  it('made for the sample organisation stop the removal, with the record of making them', async () => {
    await loadSampleData(t.db, FIFTY);
    const admin = {
      id: sampleId('person', 0),
      organisationId: SAMPLE_ORGANISATION_ID,
      requestId: 'r3',
    };
    expect(await createScimToken(t.db, admin, anyone, tokenFor('Sample directory'))).toBeDefined();
    const before = await snapshot();

    expect(await removeSampleData(t.db)).toEqual({
      removed: false,
      reason: 'has-other-rows',
      added: { audit_events: 1, scim_tokens: 1 },
    });
    expect(await snapshot()).toBe(before);
  });

  it('go with the organisation when forced, and another organisation keeps its own', async () => {
    const other = await seedEveryTable(t.db);
    await loadSampleData(t.db, FIFTY);
    const admin = {
      id: sampleId('person', 0),
      organisationId: SAMPLE_ORGANISATION_ID,
      requestId: 'r4',
    };
    await createScimToken(t.db, admin, anyone, tokenFor('Sample directory'));
    const theirs = () =>
      t.db.select().from(schema.scimTokens).where(eq(schema.scimTokens.organisationId, other));
    const before = await theirs();

    expect(await removeSampleData(t.db, { force: true })).toEqual({ removed: true, people: 50 });
    expect(await rowsOfSample('scim_tokens')).toBe(0);
    expect(await theirs()).toEqual(before);
    expect(before).toHaveLength(1);
  });
});

describe('removing when a table would keep rows of the sample organisation', () => {
  // A table added one day without `on delete cascade` to its organisation, acted out here by
  // taking that rule off a table that has it.
  it('stops, says which table, and puts everything back', async () => {
    const own = await openTestDb();
    const constraints = await own.db.execute<{ conname: string }>(sql`
      select conname from pg_constraint
      where conrelid = 'consent_events'::regclass and contype = 'f'`);
    for (const { conname } of constraints.rows) {
      await own.db.execute(
        sql`alter table consent_events drop constraint ${sql.identifier(conname)}`,
      );
    }
    await loadSampleData(own.db, FIFTY);
    const people = () =>
      own.db
        .select()
        .from(schema.users)
        .where(eq(schema.users.organisationId, SAMPLE_ORGANISATION_ID));

    await expect(removeSampleData(own.db)).rejects.toThrow(
      'consent_events keeps rows when their organisation is deleted',
    );

    expect(constraints.rows).toHaveLength(1);
    expect(await people()).toHaveLength(50);
    await own.close();
  });
});

describe('many people', () => {
  it('loads and removes 5,000 in batches', async () => {
    const started = performance.now();
    const result = await loadSampleData(t.db, { people: 5000, today: TODAY });
    const loaded = performance.now();
    const removed = await removeSampleData(t.db);
    const finished = performance.now();

    expect(result.loaded && result.counts.people).toBe(5000);
    expect(removed).toEqual({ removed: true, people: 5000 });
    console.info(
      `5,000 people: ${JSON.stringify(result.loaded && result.counts)}; loaded in ${Math.round(loaded - started)} ms, removed in ${Math.round(finished - loaded)} ms`,
    );
  }, 120_000);
});

it('rolls back the sample organisation if its active people would exceed the install limit', async () => {
  const other = await seedOrganisation(t.db);
  const id = await seedPerson(t.db, other);
  vi.stubEnv('COMPANY_MAX_PEOPLE', '1');
  try {
    await expect(loadSampleData(t.db, FIFTY)).rejects.toMatchObject({ kind: 'people', limit: 1 });
    expect(await rowsOfSample('users')).toBe(0);
    expect(
      await t.db.$count(schema.organisations, eq(schema.organisations.id, SAMPLE_ORGANISATION_ID)),
    ).toBe(0);
    expect(await t.db.$count(schema.users, eq(schema.users.id, id))).toBe(1);
  } finally {
    vi.unstubAllEnvs();
  }
});
