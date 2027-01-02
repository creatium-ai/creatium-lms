import { Readable } from 'node:stream';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ErrorBody,
  ImportCheckResponse,
  isReservedOwnFieldName,
  OWN_FIELD_LIMITS,
  OwnFieldAbout,
} from '@open-lms/contracts';
import * as openLmsDb from '@open-lms/db';
import { openTestDb, seedOrganisation, seedPerson, type OpenTestDb } from '@open-lms/db/testing';
import { allAudit, as, seedPrincipal } from '../../__tests__/people.js';
import { type Principal } from '../../auth/principal.js';
import { checkImport } from '../../people/import/check.js';

vi.mock('@open-lms/db', async (load) => {
  const real = await load<typeof openLmsDb>();
  return { ...real, listOwnFields: vi.fn(real.listOwnFields) };
});

const { createOwnField, deleteOwnField, listOwnFields, ownValuesOf, schema } = openLmsDb;
type Field = openLmsDb.OwnFieldRow;

let t: OpenTestDb;
let org: string;
let admin: Principal;
let badge: Field;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());

const actor = () => ({ id: admin.id, organisationId: org, requestId: 'r' });
const RULES: openLmsDb.OwnFieldRules = {
  limit: OWN_FIELD_LIMITS.fields,
  isReserved: (about, name) => isReservedOwnFieldName(OwnFieldAbout.parse(about), name),
};
async function made(
  name: string,
  more: Partial<Parameters<typeof createOwnField>[2]> = {},
): Promise<Field> {
  const field = {
    ...({ about: 'person', kind: 'text' } as const),
    isUnique: false,
    managersSee: false,
  };
  const outcome = await createOwnField(t.db, actor(), { ...field, name, ...more }, RULES);
  if (!outcome.ok) {
    throw new Error(outcome.refused);
  }
  return outcome.field;
}

beforeEach(async () => {
  org = await seedOrganisation(t.db);
  admin = await seedPrincipal(t, org, 'admin');
  badge = await made('Badge', { isUnique: true });
});

const UPDATE = 'updateExisting=true';
const send = (path: string, file: string) =>
  as(t, admin).post(path).set('content-type', 'text/csv').send(file);
async function check(file: string, query = UPDATE) {
  const { body } = await send(`/people/import/check?${query}`, file).expect(200);
  return ImportCheckResponse.parse(body);
}
const run = (file: string, query = UPDATE) => send(`/people/import?${query}`, file);
const errorOf = (body: unknown) => ErrorBody.parse(body).error;

const idOf = async (name: string) => {
  const people = await t.db.select().from(schema.users);
  return people.find((row) => row.organisationId === org && row.email === mail(name))?.id ?? '';
};
const mail = (name: string): string => `${name}@example.test`;
const valuesOf = async (name: string) =>
  (await ownValuesOf(t.db, org, await idOf(name), 'all'))?.map(({ value }) => value);
/** A file with a badge for each person. */
const badges = (of: Record<string, string>): string =>
  ['email,badge', ...Object.entries(of).map(([name, text]) => `${mail(name)},${text}`)].join('\n');
/** What becomes of each person of the file, by the name in their address. */
async function outcomes(file: string, query = UPDATE) {
  const { rows } = await check(file, query);
  return Object.fromEntries(
    rows.map((row) => [row.email.split('@')[0], row.reason ?? row.outcome]),
  );
}

describe('a file with columns for own fields', () => {
  it('gives new people their values, and says of the others what each becomes', async () => {
    const site = await made('Site', { kind: 'choice', options: ['North', 'South'] });
    await made('First day', { kind: 'date' });
    await made('Hours', { kind: 'number' });
    await run(`email,site,Hours\n${mail('ada')},North,38.5`).expect(200);

    const file = [
      'Hours,email,SITE,first day,badge',
      `40,${mail('ada')},south,1998-03-01,a-1`,
      `,${mail('bo')},North,,b-1`,
    ].join('\n');
    const answer = await check(file);

    expect(answer).toMatchObject({
      counts: { new: 1, changed: 1, existing: 0, refused: 0 },
      ignoredColumns: [],
      ownColumns: ['Hours', 'Site', 'First day', 'Badge'],
    });
    expect(answer.rows[0]).toMatchObject({
      changes: [],
      ownChanges: [
        [0, '38.5', '40'],
        [1, 'North', 'South'],
        [2, null, '1998-03-01'],
        [3, null, 'a-1'],
      ],
    });
    const keys = `&changes=${answer.changesKey}&columns=${answer.columnsKey}`;
    const { body } = await run(file, UPDATE + keys).expect(200);
    expect(body).toMatchObject({ added: 1, changed: 1 });
    const south = site.options[1].id;
    expect(await valuesOf('ada')).toEqual(['a-1', south, '1998-03-01', 40]);
    expect(await valuesOf('bo')).toEqual(['b-1', site.options[0].id]);
    expect(await outcomes(file)).toEqual({ ada: 'existing', bo: 'existing' });
    expect(JSON.stringify(await allAudit(t))).not.toContain('1998-03-01');
  });

  it('leaves what a person has when the cell is empty', async () => {
    await run(badges({ ada: '1' })).expect(200);
    const file = `email,name,badge\n${mail('ada')},Ada,`;
    const [row] = (await check(file)).rows;
    expect(row.changes).toEqual([{ what: 'name', from: [], to: ['Ada'] }]);
    expect(row).not.toHaveProperty('ownChanges');
    await run(file).expect(200);
    expect(await valuesOf('ada')).toEqual(['1']);
  });

  it('says which field a line is refused for, and leaves the whole line out', async () => {
    await made('Hours', { kind: 'number' });
    const file = `email,badge,hours\n${mail('ada')},1,many\n${mail('bo')},2,40`;
    const { rows, counts } = await check(file);
    expect(counts).toMatchObject({ new: 1, refused: 1 });
    expect(rows[0]).toMatchObject({
      ...{ reason: 'own_not_number', reasonField: 'Hours', ownFields: ['1', 'many'] },
    });
    // The cells are only for the file of the lines left out.
    expect(rows[1]).toMatchObject({ outcome: 'new' });
    expect(rows[1]).not.toHaveProperty('ownFields');
    await run(file).expect(409);
    await run(file, `${UPDATE}&skipRefused=true`).expect(200);
    expect(await idOf('ada')).toBe('');
    expect(await valuesOf('bo')).toEqual(['2', 40]);
  });

  it('keeps accepted values when retrying a partially imported file without updates', async () => {
    await made('Hours', { kind: 'number' });
    const file = `email,badge,hours\n${mail('ada')},A,7\n${mail('bo')},B,many`;
    const review = await check(file, '');
    expect(review.rows).toContainEqual(
      expect.objectContaining({
        email: mail('bo'),
        reason: 'own_not_number',
        reasonField: 'Hours',
      }),
    );
    const columns = `columns=${review.columnsKey}`;
    const partial = await run(file, `${columns}&skipRefused=true`).expect(200);
    expect(partial.body).toMatchObject({ added: 1, skipped: 1 });
    const original = await idOf('ada');
    expect(original).not.toBe('');
    expect(await valuesOf('ada')).toEqual(['A', 7]);
    expect(await idOf('bo')).toBe('');

    // Correcting the number does not free the badge the first import assigned.
    const clash = `email,badge,hours\n${mail('bo')},a,12.5`;
    expect((await check(clash, '')).rows[0]).toMatchObject({
      reason: 'own_taken',
      reasonField: 'Badge',
    });
    await run(clash, columns).expect(409);
    expect(await idOf('bo')).toBe('');

    const corrected = `email,badge,hours\n${mail('ada')},Y,99\n${mail('bo')},B,12.5`;
    const saved = await run(corrected, columns).expect(200);
    expect(saved.body).toMatchObject({ added: 1, changed: 0, existing: 1, skipped: 0 });
    const again = await run(corrected, columns).expect(200);
    expect(again.body).toMatchObject({ added: 0, changed: 0, existing: 2, skipped: 0 });
    expect(await idOf('ada')).toBe(original);
    expect(await valuesOf('ada')).toEqual(['A', 7]);
    expect(await valuesOf('bo')).toEqual(['B', 12.5]);
    const imports = (await allAudit(t)).filter(
      (row) => row.organisationId === org && row.action === 'person.imported',
    );
    expect(imports).toHaveLength(2);
  });

  it('answers a file without such a column as it always did', async () => {
    await seedPerson(t.db, org, { email: mail('ada'), displayName: 'A' });
    const { rows } = await check(`email,name\n${mail('ada')},Ada\n${mail('bo')},Bo\nnobody,`);
    const known = ['line', 'email', 'displayName', 'team', 'role', 'outcome', 'reason', 'changes'];
    expect(rows.map(({ outcome }) => outcome)).toEqual(['refused', 'changed', 'new']);
    expect(rows.flatMap((row) => Object.keys(row)).filter((key) => !known.includes(key))).toEqual(
      [],
    );
  });

  it('stays short for a full file: a changed line does not name its fields', async () => {
    const names = Array.from({ length: 19 }, (_, n) => `A field with a long name ${n}`);
    for (const name of names) {
      await made(name);
    }
    const first = ['email', ...names].join(',');
    const cells = (text: string) => names.map((_, n) => `${text}${n}`).join(',');
    await run(`${first}\n${mail('ada')},${cells('old')}`).expect(200);
    const { rows } = await check(`${first}\n${mail('ada')},${cells('new')}`);
    expect(rows[0].ownChanges).toHaveLength(names.length);
    expect(JSON.stringify(rows[0]).length).toBeLessThan(names.length * 25 + 200);
  });

  it('shows a change of these values as another set of changes', async () => {
    await run(badges({ ada: '1' })).expect(200);
    const file = badges({ ada: '3' });
    const { changesKey } = await check(file);
    await run(badges({ ada: '2' })).expect(200);
    const { body } = await run(file, `${UPDATE}&changes=${changesKey}`).expect(409);
    expect(errorOf(body).details?.[0].path).toBe('file.changed_since');
    expect(await valuesOf('ada')).toEqual(['2']);
  });
});

describe('the headings', () => {
  it.each([
    ['the same heading twice', 'email,badge,Badge'],
    ['one in two spellings', 'email,Cost center,cost  CENTER'],
  ])('a file with %s is told so', async (_what, first) => {
    await made('Cost center');
    const { body } = await send('/people/import/check', `${first}\n${mail('ada')},1,2`).expect(400);
    expect(errorOf(body).details?.[0].path).toBe('file.columns');
  });

  it('are compared as the names of two fields are', async () => {
    await made('Cost-center');
    await made('Cost center');
    const file = `email,cost center,COST-CENTER,cost_center\n${mail('ada')},space,dash,neither`;
    const { ownColumns, ignoredColumns } = await check(file);
    expect({ ownColumns, ignoredColumns }).toEqual({
      ownColumns: ['Cost center', 'Cost-center'],
      ignoredColumns: ['cost_center'],
    });
    await run(file).expect(200);
    expect(await valuesOf('ada')).toEqual(['dash', 'space']);
  });

  it('fill their fields in a file of the lines left out, which marks a formula', async () => {
    await made('+Allowance');
    const file = `left out line,email,'+Allowance\n2,${mail('ada')},'+5`;
    expect(await check(file)).toMatchObject({
      ...{ ownColumns: ['+Allowance'], ignoredColumns: ['left out line'] },
    });
    await run(file).expect(200);
    expect(await valuesOf('ada')).toEqual(['+5']);
  });

  it('that two fields can have are refused, with nobody saved', async () => {
    await made("'+A");
    await made('+A');
    const file = `email,'+A\n${mail('ada')},5`;
    for (const path of ['/people/import/check', '/people/import']) {
      const { body } = await send(path, file).expect(400);
      expect(errorOf(body).details).toMatchObject([{ path: 'file.columns', column: 2 }]);
    }
    expect(await idOf('ada')).toBe('');

    await run(`email,+A\n${mail('ada')},5`).expect(200);
    expect(await valuesOf('ada')).toEqual(['5']);
  });

  it('are not used when they name no field, or one of another company', async () => {
    const other = await seedOrganisation(t.db);
    const theirs = await seedPrincipal(t, other, 'admin');
    const field = { about: 'person', kind: 'text', isUnique: false, managersSee: true } as const;
    const who = { id: theirs.id, organisationId: other, requestId: 'r' };
    await createOwnField(t.db, who, { ...field, name: 'Desk' }, RULES);
    const answer = await check(`email,desk,phone\n${mail('ada')},1,2`);
    expect(answer.ignoredColumns).toEqual(['desk', 'phone']);
    expect(answer).not.toHaveProperty('ownColumns');
  });

  it('of a field the caller may not see are like any other that names none', async () => {
    await made('Desk', { managersSee: true });
    await run(badges({ ada: 'secret' })).expect(200);
    const file = Buffer.from(`email,badge,desk\n${mail('bo')},SECRET,1`);
    const caller = { ...admin, permissions: [] };
    const raw = { length: file.length, open: () => Readable.from([file]) };
    const answer = await checkImport(t.db, caller, { updateExisting: true }, raw);
    expect(answer).toMatchObject({ ignoredColumns: ['badge'], ownColumns: ['Desk'] });
    expect(answer.rows[0]).toMatchObject({ outcome: 'new' });
    expect(JSON.stringify(answer)).not.toMatch(/secret/i);
  });
});

describe('a field where no two people can have the same', () => {
  beforeEach(() => run(badges({ ada: 'A', bo: 'B', cy: 'C' })).expect(200));

  it('tells both lines that give one text, also in another letter case', async () => {
    const file = badges({ new1: 'x9', new2: 'X9', new3: 'x8' });
    expect(await outcomes(file)).toEqual({ new1: 'own_twice', new2: 'own_twice', new3: 'new' });
    // Also when one of the two has it already.
    expect(await outcomes(badges({ ada: 'A', new1: 'a' }))).toEqual({
      ...{ ada: 'own_twice', new1: 'own_twice' },
    });
  });

  it('does not count a line that is refused for something else', async () => {
    const file = `${badges({ new1: 'x9' })}\nnobody,x9\n${mail('new1')},x9`;
    const { counts } = await check(file);
    expect(counts).toMatchObject({ new: 1, refused: 2 });
  });

  it('says that somebody has a text, and never who', async () => {
    const answer = await check(badges({ new1: 'a' }));
    expect(answer.rows[0]).toMatchObject({ reason: 'own_taken', reasonField: 'Badge' });
    const said = JSON.stringify(answer);
    expect(said).not.toContain(mail('ada'));
    expect(said).not.toContain(await idOf('ada'));
  });

  it('lets people swap, and hand one on to somebody new', async () => {
    const file = badges({ ada: 'b', bo: 'a', cy: 'c2', new1: 'c' });
    expect(await outcomes(file)).toEqual({
      ...{ ada: 'changed', bo: 'changed', cy: 'changed', new1: 'new' },
    });
    await run(file).expect(200);
    expect(await Promise.all(['ada', 'bo', 'cy', 'new1'].map(valuesOf))).toEqual([
      ...[['b'], ['a'], ['c2'], ['c']],
    ]);
  });

  it('refuses all who wait for a text that somebody keeps after all', async () => {
    await seedPerson(t.db, org, { email: mail('dee') });
    await run(badges({ dee: 'D' })).expect(200);
    await run(badges({ eve: 'E' })).expect(200);
    // Eve is not in the file, so Dee keeps D, and so on.
    const file = badges({ ada: 'B', bo: 'C', cy: 'D', dee: 'E', new1: 'A' });
    expect(await outcomes(file)).toEqual({
      ...{ ada: 'own_taken', bo: 'own_taken', cy: 'own_taken', dee: 'own_taken' },
      new1: 'own_taken',
    });
  });

  it('keeps the text of somebody the file does not update, or leaves empty', async () => {
    const file = badges({ ada: 'A2', new1: 'A' });
    expect(await outcomes(file, '')).toEqual({ ada: 'existing', new1: 'own_taken' });
    expect(await outcomes(badges({ ada: '', new1: 'A' }))).toEqual({
      ...{ ada: 'existing', new1: 'own_taken' },
    });
  });
});

describe('fields that are changed after the check', () => {
  const drop = async () => {
    await deleteOwnField(t.db, actor(), badge.id, { revision: badge.revision });
  };

  it('imports nothing when a column stands for another field, or none', async () => {
    const file = badges({ ada: '1' });
    const { columnsKey } = await check(file);
    await drop();
    const query = `${UPDATE}&columns=${columnsKey}`;
    expect(errorOf((await run(file, query).expect(409)).body).details?.[0].path).toBe(
      'file.fields_changed',
    );
    await made('Badge');
    await run(file, query).expect(409);
    expect(await idOf('ada')).toBe('');
  });

  it('imports nothing when a heading that named none names one by now', async () => {
    const file = `email,desk\n${mail('ada')},1`;
    const { columnsKey } = await check(file);
    await made('Desk');
    await run(file, `columns=${columnsKey}`).expect(409);
    expect(await idOf('ada')).toBe('');
  });

  it('imports nothing when a field is deleted while the file is imported', async () => {
    const fields = await listOwnFields(t.db, org, 'person');
    await drop();
    vi.mocked(listOwnFields).mockResolvedValueOnce(fields);
    const { body } = await run(badges({ ada: '1' })).expect(409);
    expect(errorOf(body).details?.[0].path).toBe('file.fields_changed');
    expect(await idOf('ada')).toBe('');
  });
});
