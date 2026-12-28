import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openCompany, type Company } from './company.js';
import { type CourseName } from './contents.js';
import { faultsIn, names, neverNamed } from './faults.js';
import { sendAll } from './letters.js';
import { READERS, readAll, readsOf, type Answers } from './reads.js';
import { REFUSED, REMOVALS, type Removal, type Step } from './removals.js';
import { type Answer } from './world.js';

const LEARNERS = ['lena', 'luis', 'gina'] as const;
type Learner = (typeof LEARNERS)[number];

/** What a learner reads of their own. The file of their data keeps what was. */
const HERS = /^\/me\/(?!data-export)/;

const OPEN = 200;
const NOT_FOUND = 404;

let c: Company;
const before: Record<string, Answers> = {};
/** What each reader asks again: not what their role never opens. */
const asked: Record<string, string[]> = {};
let had: Record<Learner, CourseName[]>;

beforeAll(async () => {
  c = await openCompany();
  const paths = readsOf(c);
  for (const who of READERS) {
    before[who] = await readAll(c, who, paths);
    asked[who] = paths.filter((path) => !isClosed(before[who].get(path)));
  }
  had = await coursesOfAll();
}, 120_000);
afterAll(() => c.close());

const isClosed = (answer?: Answer) => answer?.status === 403 && answer.text.includes('"forbidden"');

async function everyAnswer(): Promise<Record<string, Answers>> {
  const all: Record<string, Answers> = {};
  for (const who of READERS) {
    all[who] = await readAll(c, who, asked[who]);
  }
  return all;
}

/** What is under My courses of each learner, by name. */
async function coursesOfAll() {
  const all: Partial<typeof had> = {};
  for (const who of LEARNERS) {
    const { status, text } = await c.ask(who, 'get', '/me/courses');
    const { items } = (status === 200 ? JSON.parse(text) : { items: [] }) as {
      items: { course: { title: CourseName } }[];
    };
    all[who] = items.map(({ course }) => course.title).sort();
  }
  return all as typeof had;
}

/** Whom Mona may read about as the lead of a team, and whether Arno may read the courses. */
async function openToStaff() {
  const people = await c.ask('mona', 'get', '/people');
  const { items } = (people.status === 200 ? JSON.parse(people.text) : { items: [] }) as {
    items: { id: string }[];
  };
  const team = LEARNERS.filter((name) => items.some(({ id }) => id === c.who[name]));
  return { team, writes: (await c.ask('arno', 'get', '/courses')).status === 200 };
}

const left = (who: Learner, loses: Removal['loses'] = {}): CourseName[] => {
  const lost = loses[who] ?? [];
  return lost === 'everything' ? [] : had[who].filter((title) => !lost.includes(title));
};

/** Where Lena still reads of a course that is not hers any more. */
const stillNames = (answers: Answers, { lena = [] }: Removal['loses'] = {}): string[] =>
  lena === 'everything'
    ? []
    : [...answers].flatMap(([path, { status, text }]) =>
        status === 200 && (HERS.test(path) || path.endsWith(c.calendars.lena))
          ? lena.filter((title) => text.includes(title)).map((title) => `${path} names ${title}`)
          : [],
      );

/** What an admin is answered at each address that has to be closed afterwards. */
async function statusesOf(paths: string[]): Promise<number[]> {
  const all: number[] = [];
  for (const path of paths) {
    all.push((await c.ask('ada', 'get', path)).status);
  }
  return all;
}

/** The names that an admin still reads at their address. */
async function stillRead(out: readonly (readonly [string, string])[]): Promise<string[]> {
  const read: string[] = [];
  for (const [path, name] of out) {
    const { status, text } = await c.ask('ada', 'get', path);
    expect(status, path).toBe(OPEN);
    if (names(text, name)) {
      read.push(`${path} names ${name}`);
    }
  }
  return read;
}

/** What a row says of the thing itself. It has to say something. */
function saidOf({ gone, keptIn, closed, out, stays }: Removal) {
  expect(gone ?? stays).toBeDefined();
  const taken = { gone: gone?.(c) ?? [], keptIn: keptIn?.(c) ?? [] };
  return { taken, closed: closed?.(c) ?? [], out: out?.(c) ?? [] };
}

async function take(steps: ReturnType<Removal['steps']>): Promise<void> {
  for (const step of steps) {
    if (typeof step === 'function') {
      await step();
    } else {
      const [method, path, body, by = 'ada'] = step;
      await c.sure(by, method, path, body);
    }
  }
}

describe('with everything there', () => {
  it('has no fault to begin with', () => {
    expect(
      READERS.flatMap((who) => faultsIn(before[who], before[who], { gone: [], keptIn: [] })),
    ).toEqual([]);
  });
});

describe('after it is taken away', () => {
  it.each(REMOVALS)('$what', { timeout: 120_000 }, async (removal) => {
    await c.undone(async () => {
      const { steps, loses, staff } = removal;
      const { taken, closed, out } = saidOf(removal);
      expect(neverNamed(Object.values(before), taken.gone)).toEqual([]);
      expect(await statusesOf(closed)).toEqual(closed.map(() => OPEN));
      expect(await stillRead(out)).toHaveLength(out.length);
      await take(steps(c));
      const now = await everyAnswer();
      const faults = READERS.flatMap((who) =>
        faultsIn(now[who], before[who], taken).map((fault) => `${who} ${fault}`),
      );
      expect(faults).toEqual([]);
      expect(await statusesOf(closed)).toEqual(closed.map(() => NOT_FOUND));
      expect(await stillRead(out)).toEqual([]);
      expect(stillNames(now.lena, loses)).toEqual([]);
      const has = await coursesOfAll();
      expect(has).toEqual({
        lena: left('lena', loses),
        luis: left('luis', loses),
        gina: left('gina', loses),
      });
      expect(await openToStaff()).toEqual({ team: ['lena', 'gina'], writes: true, ...staff });
      const { problems, about } = await sendAll(c);
      expect(problems).toEqual([]);
      for (const who of LEARNERS) {
        const told = about[`${who}@example.test`] ?? [];
        expect(told.filter((title) => !has[who].includes(title as CourseName))).toEqual([]);
        expect(told.length > 0).toBe(has[who].length > 0);
      }
    });
  });
});

describe('what something else still needs', () => {
  it.each(REFUSED)('$what stays', async ({ first, step, says }) => {
    await c.undone(async () => {
      await take(first?.(c) ?? []);
      const [method, path]: Step = step(c);
      const { status, text } = await c.ask('ada', method, path);
      expect([403, 409]).toContain(status);
      expect(text).toContain(says);
    });
  });
});
