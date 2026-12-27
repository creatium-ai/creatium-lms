import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PeoplePage } from '@open-lms/contracts';
import { seedPerson } from '@open-lms/db/testing';
import {
  openWorld,
  place,
  seedTree,
  type Caller,
  type Tree,
  type World,
} from '../../__tests__/org-tree-world.js';

let w: World;
let tree: Tree;
let admin: Caller;
/** Manages Sales and what is below it, and is in no team. */
let ofSales: Caller;

async function seedIn(displayName: string, unitId: string, over: string[] = []): Promise<void> {
  const id = await seedPerson(w.db, tree.org, {
    displayName,
    email: `${displayName.toLowerCase()}@example.test`,
  });
  await place(w.db, tree.org, unitId, id);
  for (const unit of over) {
    await w.giveOver(tree.org, id, unit);
  }
}

beforeAll(async () => {
  w = await openWorld();
  tree = await seedTree(w.db);
  admin = await w.signedIn(tree.org, 'admin');
  ofSales = await w.signedIn(tree.org);
  await w.giveOver(tree.org, ofSales.id, tree.sales);
  await seedIn('Ada', tree.sales, [tree.leeds, tree.support]);
  await seedIn('Bo', tree.sales, [tree.support]);
  await seedIn('Cy', tree.sales);
});

afterAll(async () => {
  await w.close();
});

const list = async (caller: Caller, query: Record<string, string> = {}) => {
  const res = await w.as(caller).get('/people').query(query);
  expect(res.status).toBe(200);
  return { text: res.text, items: PeoplePage.parse(res.body).items };
};
const namesOf = ({ items }: Awaited<ReturnType<typeof list>>) =>
  items.map(({ displayName }) => displayName).filter((name) => name !== null);
const unitRolesOf = ({ items }: Awaited<ReturnType<typeof list>>, name: string) =>
  items.find(({ displayName }) => displayName === name)?.unitRoles;

describe('GET /people, for people who manage a team', () => {
  it('says which teams they manage, and leaves their roles across the organisation empty', async () => {
    const page = await list(admin);
    expect(unitRolesOf(page, 'Ada')).toEqual([
      {
        role: 'manager',
        items: [
          { id: tree.leeds, name: 'Leeds' },
          { id: tree.support, name: 'Support' },
        ],
        total: 2,
      },
    ]);
    expect(page.items.find(({ displayName }) => displayName === 'Ada')?.roles).toEqual([]);
    expect(unitRolesOf(page, 'Cy')).toEqual([]);
  });

  it('finds them with any_manager, and not with the role across the organisation', async () => {
    const found = await list(admin, { role: 'any_manager' });
    expect(namesOf(found)).toEqual(['Ada', 'Bo']);
    expect(found.items.map(({ id }) => id)).toContain(ofSales.id);
    expect((await list(admin, { role: 'manager' })).items).toEqual([]);
  });

  it('tells a manager of Sales nothing of a role over Support, by name or by number', async () => {
    const page = await list(ofSales);
    expect(unitRolesOf(page, 'Ada')).toEqual([
      { role: 'manager', items: [{ id: tree.leeds, name: 'Leeds' }], total: 1 },
    ]);
    expect(unitRolesOf(page, 'Bo')).toEqual([]);
    expect(page.text).not.toContain('Support');
    expect(page.text).not.toContain(tree.support);
  });

  it('gives that role away by neither filter', async () => {
    expect(namesOf(await list(ofSales, { role: 'any_manager' }))).toEqual(['Ada']);
    expect(namesOf(await list(ofSales, { role: 'none' }))).toEqual(['Bo', 'Cy']);
    expect(namesOf(await list(admin, { role: 'none' }))).toEqual(['Cy']);
  });
});
