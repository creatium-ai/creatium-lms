import { eq, sql } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import { cmi5Packages } from '../../schema.js';
import { type Database } from '../../sign-in.js';

/** What a unit's statements are judged by. Its blocks are all that the course has. */
const JUDGED = ['id', 'blockIds'];
const LAUNCHED = [
  ...JUDGED,
  'location',
  'moveOn',
  'masteryScore',
  'launchMethod',
  'launchParameters',
  'entitlementKey',
];

/** As it is written in stored JSON. Postgres refuses to take apart what has one, so it comes whole. */
const NUL = '\\u0000';

/** The id of a package's course and these fields of its units, in the standards library's terms. */
const reading =
  (fields: readonly string[]) =>
  async (db: Database | Transaction, packageId: string): Promise<unknown> => {
    const { id, structure } = cmi5Packages;
    const columns = sql.raw(fields.map((field) => `"${field}" json`).join(', '));
    const units = sql`(select coalesce(json_agg(unit), '[]')
      from json_to_recordset(course.aus) as unit(${columns}))`;
    const narrow = sql`(select json_build_object('id', course.id, 'aus', ${units})
      from json_to_record(${structure}) as course(id json, aus json))`;
    const [found] = await db
      .select({
        course: sql`case when strpos(${structure}::text, ${NUL}) > 0
          then ${structure} else ${narrow} end`,
      })
      .from(cmi5Packages)
      .where(eq(id, packageId));
    return found?.course;
  };

/** The course as a launch needs it. */
export const findCmi5CourseToLaunch = reading(LAUNCHED);

/** The course as cmi5 defined statements need it. */
export const findCmi5CourseToJudge = reading(JUDGED);
