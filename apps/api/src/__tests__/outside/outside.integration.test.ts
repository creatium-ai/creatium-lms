import { afterAll, beforeAll, expect, it } from 'vitest';
import { CALLERS, type Name, NAMES } from './callers.js';
import { type Answers, type Company, openCompany } from './company.js';
import { EVENTS } from './events.js';
import { READS } from './reads.js';

// Who has a part of the company is told about that part. So whatever others do, no answer to them
// may change: not a name, not a count, not how many pages there are.

let company: Company;
/** What each was answered last. */
const last = new Map<Name, Answers>();
const readsOf = (who: Name) => READS.filter(({ label }) => last.get(who)!.has(label));

beforeAll(async () => {
  company = await openCompany();
  for (const who of NAMES) {
    const all = await company.answers(who, READS);
    last.set(who, new Map([...all].filter(([, { status }]) => status !== 403)));
  }
});
afterAll(() => company.close());

const differing = (before: Answers, after: Answers): string[] =>
  [...after.keys()].filter((label) => {
    const [was, is] = [before.get(label), after.get(label)];
    return was?.status !== is?.status || was?.text !== is?.text;
  });

it.each(Object.entries(CALLERS))('has answers of its own: %s', (who, { reads, ...rest }) => {
  const own = [...last.get(who as Name)!];
  // The phone check only says that alerts are on, so it answers with nothing in it.
  const good = (label: string) => (label === 'GET /me/devices' ? 204 : 200);
  const without = own
    .filter(([label, { status }]) => status !== good(label))
    .map(([label]) => label);
  expect(own.map(([label]) => label)).toContain(reads);
  const notFound = 'notFound' in rest ? rest.notFound : [];
  expect(without).toEqual(notFound);
  for (const label of notFound) {
    expect(last.get(who as Name)!.get(label)?.status, label).toBe(404);
  }
});

it.each(Object.entries(EVENTS))('only an admin is told that %s', async (_event, event) => {
  const told = READS.filter(({ label }) => event.tells.includes(label));
  const before = await company.answers('admin', told);
  await event.happens(company);
  const changed: Partial<Record<Name, string[]>> = {};
  for (const who of NAMES) {
    const now = await company.answers(who, readsOf(who));
    changed[who] = differing(last.get(who)!, now);
    last.set(who, now);
  }
  const mates = event.mates ?? [];
  expect(changed).toEqual({ learner: mates, lead: mates, author: mates });
  expect(differing(before, await company.answers('admin', told)).sort()).toEqual(
    [...event.tells].sort(),
  );
});
