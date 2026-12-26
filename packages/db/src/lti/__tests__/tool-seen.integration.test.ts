import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ltiPolicy, seedLtiTool } from '../../__tests__/lti-seeds.js';
import { auditAbout, seedActor } from '../../__tests__/people.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { changeLtiTool, findLtiTool, type LtiToolEdit } from '../tools.js';

type Fields = NonNullable<LtiToolEdit['allowedFields']>;
const REFUSED = { status: 'changed_meanwhile', fields: ['allowedFields'] };

let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});
afterAll(() => t.close());

/** Saves `edit` for a tool that is told `now`. */
async function save(now: Fields, edit: LtiToolEdit) {
  const actor = await seedActor(t.db, org, 'it_admin');
  const { id } = await seedLtiTool(t.db, org, { allowedFields: now });
  const result = await changeLtiTool(t.db, actor, ltiPolicy, id, edit);
  return { result, tool: await findLtiTool(t.db, org, id), audit: await auditAbout(t.db, id) };
}

describe('a change of the personal fields of a tool, with the ones that were seen', () => {
  it('writes nothing at all when they are others now', async () => {
    const edit: LtiToolEdit = {
      name: 'Mine',
      allowedFields: ['email', 'roles'],
      was: { allowedFields: ['email'] },
    };
    const { result, tool, audit } = await save([], edit);
    expect(result).toEqual(REFUSED);
    expect(tool).toMatchObject({ allowedFields: [] });
    expect(tool?.name).not.toBe('Mine');
    expect(audit).toEqual([]);
  });

  it.each<[string, Fields, LtiToolEdit]>([
    ['they are the same', ['email'], { was: { allowedFields: ['email'] } }],
    [
      'only their order is another',
      ['name', 'email'],
      { was: { allowedFields: ['email', 'name'] } },
    ],
    ['a save without an answer had stored them', ['roles'], { was: { allowedFields: ['email'] } }],
    ['it does not say which were seen', ['name'], {}],
  ])('is made when %s', async (_, now, edit) => {
    const { result, tool } = await save(now, { ...edit, name: 'Mine', allowedFields: ['roles'] });
    expect(result.status).toBe('changed');
    expect(tool).toMatchObject({ name: 'Mine', allowedFields: ['roles'] });
  });

  it('is not compared when it leaves them alone', async () => {
    const { tool } = await save([], { name: 'Mine', was: { allowedFields: ['email'] } });
    expect(tool).toMatchObject({ name: 'Mine', allowedFields: [] });
  });
});
