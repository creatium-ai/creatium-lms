import { describe, expect, it } from 'vitest';
import { type Cmi5Block, type Cmi5CourseOutline, type Cmi5Node } from '../../course/types.js';
import { CMI5_VERBS } from '../../vocabulary.js';
import { checkCmi5Statements } from '../check.js';
import { evaluateCmi5Satisfaction } from '../satisfaction.js';
import { type Cmi5Registration } from '../types.js';
import { auStatement, course, IDS, initialized, RESULTS, started, T0 } from './harness.js';

const READ = 'http://adlnet.gov/expapi/verbs/experienced';
const UNITS = [IDS.igneous, IDS.sedimentary, IDS.quiz, IDS.reading];

const outline = (): Cmi5CourseOutline => {
  const { id, aus } = course();
  return { id, aus: aus.map((au) => ({ id: au.id, blockIds: au.blockIds })) };
};

/** A registration where only these AUs are met. */
function met(ids: readonly string[]): Cmi5Registration {
  const { registration } = started();
  const aus = registration.aus.map((au) => ({
    ...au,
    moveOn: 'Completed' as const,
    completedAt: ids.includes(au.publisherId) ? '2026-12-22T09:00:00.000Z' : null,
  }));
  return { ...registration, aus };
}

const unitsIn = (nodes: readonly Cmi5Node[]): string[] =>
  nodes.flatMap((node) => (node.kind === 'au' ? [node.id] : unitsIn(node.children)));
const isMet = (block: Cmi5Block, ids: readonly string[]) =>
  unitsIn(block.children).every((id) => ids.includes(id));

/** Every choice of the AUs of the course. */
const CHOICES = Array.from({ length: 2 ** UNITS.length }, (_, bits) =>
  UNITS.filter((_unit, place) => (bits >> place) % 2 === 1),
);

describe('a course told only by its AUs and the blocks they are in', () => {
  it.each(CHOICES.map((ids) => [ids]))('is satisfied as the whole one is, with %j met', (ids) => {
    const whole = course();
    const expected = {
      aus: ids,
      blocks: whole.blocks.filter((block) => isMet(block, ids)).map(({ id }) => id),
      course: ids.length === UNITS.length,
    };
    expect(evaluateCmi5Satisfaction(whole, met(ids))).toEqual(expected);
    expect(evaluateCmi5Satisfaction(outline(), met(ids))).toEqual(expected);
  });

  it('is needed for cmi5 defined statements only', () => {
    const session = initialized(IDS.quiz);
    const options = { now: T0 + 5000, graceSeconds: 60 };
    const allowed = auStatement(session, READ, { cmi5Category: false });
    expect(checkCmi5Statements(session.registration, undefined, [allowed], options)).toMatchObject({
      ok: true,
      kinds: ['allowed'],
      statements: [],
    });
    const defined = auStatement(session, 'completed', { result: RESULTS.completed });
    expect(defined.verb.id).toBe(CMI5_VERBS.completed);
    expect(() =>
      checkCmi5Statements(session.registration, undefined, [allowed, defined], options),
    ).toThrow(/needs the course/);
  });
});
