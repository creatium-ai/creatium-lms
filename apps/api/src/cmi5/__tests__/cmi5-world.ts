import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import request from 'supertest';
import { type Cmi5Launch, LaunchResponse } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { cmi5, type xapi } from '@open-lms/standards';
import { type Actor } from '../../__tests__/world.js';
import { newCourse, type PlayerWorld } from '../../scorm/__tests__/player-world.js';
import { buildZip, type ZipEntrySpec } from '../../scorm/package/__tests__/zip-builder.js';

const PUBLISHER = 'https://courses.example.org/cmi5/ladders';

export interface AuSpec {
  /** Attributes of the `au` element. */
  attributes?: string;
  url?: string;
  /** Elements after the `url`. */
  more?: string;
}

const text = (words: string) => `<langstring lang="en">${words}</langstring>`;

const auXml = (
  { attributes = 'moveOn="Completed"', url = 'index.html', more = '' }: AuSpec,
  n = 1,
) =>
  `<au id="${PUBLISHER}/aus/${n}" ${attributes}>
    <title>${text('Ladders')}</title><description>${text('How to use one')}</description>
    <url>${url}</url>${more}
  </au>`;

export const courseXml = (...aus: AuSpec[]): string => `<?xml version="1.0" encoding="utf-8"?>
<courseStructure xmlns="https://w3id.org/xapi/profiles/cmi5/v1/CourseStructure.xsd">
  <course id="${PUBLISHER}">
    <title>${text('Ladder safety')}</title><description>${text('Up and down')}</description>
  </course>
  ${(aus.length === 0 ? [{}] : aus).map((au, index) => auXml(au, index + 1)).join('\n')}
</courseStructure>`;

export const cmi5Zip = (xml = courseXml(), extra: ZipEntrySpec[] = []): Buffer =>
  buildZip([
    { name: 'cmi5.xml', data: xml },
    { name: 'index.html', data: '<html><body>Ladders</body></html>' },
    ...extra,
  ]);

export const uploadCmi5 = (w: PlayerWorld, courseId: string, zip = cmi5Zip()) =>
  w.author.upload(`/courses/${courseId}/cmi5-package`, zip);

export interface Seat {
  courseId: string;
  learner: Actor;
  itemId?: string;
}

/** A published cmi5 course with one enrolled learner. */
export const seat = (w: PlayerWorld, au: AuSpec = {}): Promise<Seat> => seatOn(w, courseXml(au));

/** The same with a course structure of its own. */
export async function seatOn(w: PlayerWorld, xml: string): Promise<Seat> {
  const courseId = await newCourse(w);
  await uploadCmi5(w, courseId, cmi5Zip(xml));
  await w.author.call('post', `/courses/${courseId}/publish`);
  const learner = await w.actor();
  await w.db
    .insert(schema.enrolments)
    .values({ organisationId: w.org, userId: learner.id, courseId });
  return { courseId, learner };
}

export interface Opened extends Cmi5Launch {
  attemptId: string;
  attempt: LaunchResponse['attempt'];
  launchId: string;
  url: URL;
  /** The value of a name cmi5 adds to the address. */
  named: (name: string) => string;
}

export async function openCourse({ courseId, learner, itemId }: Seat): Promise<Opened> {
  const course = `/me/courses/${courseId}`;
  const target = itemId ? `${course}/items/${itemId}` : course;
  const res = await learner.call('post', `${target}/launch`);
  return openedOf(LaunchResponse.parse(res.body));
}

export function openedOf({ cmi5: launch, attempt, launchId }: LaunchResponse): Opened {
  if (!launch) {
    throw new Error('the course has nothing to open');
  }
  const url = new URL(launch.launchUrl);
  const named = (name: string) => url.searchParams.get(name) ?? '';
  return { ...launch, attemptId: attempt.attemptId, attempt, launchId, url, named };
}

export const askToken = (w: Pick<PlayerWorld, 'content'>, opened: Opened) =>
  request(w.content).post(new URL(opened.named('fetch')).pathname);

/** Gives the initialized session a known duration without waiting on the test clock. */
export async function ageSession({ db }: PlayerWorld, opened: Opened, seconds: number) {
  const registration = eq(schema.cmi5Registrations.id, opened.named('registration'));
  const [stored] = await db
    .select({ record: schema.cmi5Registrations.record })
    .from(schema.cmi5Registrations)
    .where(registration);
  const record = stored?.record as cmi5.Cmi5Registration | undefined;
  const session = record?.session;
  if (!session?.lastReceivedAt) {
    throw new Error('No initialized cmi5 session');
  }
  const launchedAt = new Date(Date.parse(session.lastReceivedAt) - seconds * 1000).toISOString();
  await db
    .update(schema.cmi5Registrations)
    .set({ record: { ...record, session: { ...session, launchedAt } } })
    .where(registration);
  await db
    .update(schema.attempts)
    .set({ startedAt: sql`now() - interval '1 minute'` })
    .where(eq(schema.attempts.id, opened.attemptId));
}

type Method = 'get' | 'head' | 'put' | 'post' | 'delete' | 'patch';

interface Sending {
  query?: Record<string, string>;
  body?: string | object;
  headers?: Record<string, string>;
}

/** The content's side of a launch: what an AU in the learner's browser would do. */
export interface Au {
  opened: Opened;
  send: (method: Method, path: string, sending?: Sending) => request.Test;
  /** A right cmi5 defined statement of this launch. */
  says: (verb: cmi5.Cmi5Verb, result?: xapi.Result) => xapi.Statement & { id: string };
  /** A statement that cmi5 allows and does not define: content sends as many as it likes. */
  sawPage: () => xapi.Statement & { id: string };
  post: (...statements: xapi.Statement[]) => request.Test;
  /** The parameters of the State API for this launch. */
  state: (stateId?: string) => Record<string, string>;
  profile: (profileId?: string) => Record<string, string>;
}

export const COMPLETED: xapi.Result = { completion: true, duration: 'PT1M' };
export const PASSED: xapi.Result = { success: true, duration: 'PT1M' };
export const TIMED: xapi.Result = { duration: 'PT2M' };

function statementOf(
  opened: Opened,
  template: cmi5.Cmi5ContextTemplate,
  verb: cmi5.Cmi5Verb,
  result?: xapi.Result,
) {
  const judged = result?.success !== undefined || result?.completion !== undefined;
  const category = [{ id: cmi5.CMI5_CATEGORY }, ...(judged ? [{ id: cmi5.MOVE_ON_CATEGORY }] : [])];
  return {
    id: randomUUID() as string,
    actor: JSON.parse(opened.named('actor')) as xapi.Agent,
    verb: { id: cmi5.CMI5_VERBS[verb] },
    object: { id: opened.named('activityId') },
    context: { ...template, contextActivities: { ...template.contextActivities, category } },
    timestamp: new Date().toISOString(),
    ...(result && { result }),
  };
}

/** Opens the course or lesson, takes the token and reads the launch data, as every AU starts. */
export const start = async (w: Pick<PlayerWorld, 'content'>, at: Seat): Promise<Au> =>
  startOn(w, await openCourse(at));

/** The same for what was opened already. */
export async function startOn(w: Pick<PlayerWorld, 'content'>, opened: Opened): Promise<Au> {
  const fetched = await askToken(w, opened);
  const token = (fetched.body as Record<string, string>)['auth-token'];
  const base = new URL(opened.named('endpoint')).pathname;
  const send: Au['send'] = (method, path, { query = {}, body, headers = {} } = {}) => {
    const site = request(w.content);
    const sent = site[method](`${base}${path}`)
      .query(query)
      .set({ authorization: `Basic ${token}`, 'x-experience-api-version': '1.0.3', ...headers });
    return body === undefined ? sent : sent.send(body);
  };
  const agent = opened.named('actor');
  const profile = (profileId?: string) => ({ agent, ...(profileId && { profileId }) });
  const state = (stateId?: string) => ({
    agent,
    activityId: opened.named('activityId'),
    registration: opened.named('registration'),
    ...(stateId && { stateId }),
  });
  const read = await send('get', 'activities/state', { query: state('LMS.LaunchData') });
  const { contextTemplate } = read.body as cmi5.Cmi5LaunchDataDocument;
  const says: Au['says'] = (verb, result) => statementOf(opened, contextTemplate, verb, result);
  return {
    opened,
    send,
    says,
    sawPage: () => ({
      ...says('initialized'),
      verb: { id: 'http://adlnet.gov/expapi/verbs/experienced' },
      context: { ...contextTemplate },
    }),
    post: (...statements) => send('post', 'statements', { body: statements }),
    state,
    profile,
  };
}
