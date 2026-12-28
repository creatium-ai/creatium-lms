import { type Prerequisite, type RuleProblem } from './prerequisites.js';
import { LESSON_STATUSES, type LessonStatus } from './vocabulary.js';

type RecordOfLessons = ReadonlyMap<string, LessonStatus>;

function test(rule: Prerequisite, states: RecordOfLessons): boolean | undefined {
  if ('id' in rule) {
    const value = states.get(rule.id);
    if (!value) {
      return undefined;
    }
    return rule.status ? rule.status === value : value === 'passed' || value === 'completed';
  }
  if ('not' in rule) {
    const value = test(rule.not, states);
    return value === undefined ? undefined : !value;
  }
  return threshold(rule, states);
}
function threshold(rule: Extract<Prerequisite, { minimum: number }>, states: RecordOfLessons) {
  let yes = 0;
  let unknown = 0;
  for (const child of rule.of) {
    const value = test(child, states);
    if (value === undefined) {
      unknown++;
    } else if (value) {
      yes++;
    }
  }
  if (yes >= rule.minimum) {
    return true;
  }
  return yes + unknown < rule.minimum ? false : undefined;
}

export function identifiersIn(rule: Prerequisite): string[] {
  if ('id' in rule) {
    return [rule.id];
  }
  return 'not' in rule ? identifiersIn(rule.not) : rule.of.flatMap(identifiersIn);
}

export function meetsPrerequisite(rule: Prerequisite, states: RecordOfLessons): boolean {
  const all = new Map(states);
  for (const id of identifiersIn(rule)) {
    if (!all.has(id)) {
      all.set(id, 'not attempted');
    }
  }
  return test(rule, all) === true;
}

// Find a witness before accepting a rule. Stop on a decided branch and cap the work even
// for adversarial combinations of contradictory clauses.
const BUDGET = 100000;
export function impossibleRule(
  rule: Prerequisite,
  budget = { remaining: BUDGET },
): RuleProblem | undefined {
  const ids = identifiersIn(rule);
  const unique = [...new Set(ids)];
  const states = new Map<string, LessonStatus>();
  if (LESSON_STATUSES.some((status) => test(rule, new Map(unique.map((id) => [id, status]))))) {
    return;
  }
  let left = BUDGET;
  function possible(at: number): boolean {
    budget.remaining -= ids.length;
    left -= ids.length;
    if (left < 0 || budget.remaining < 0 || at > 100) {
      left = -1;
      return false;
    }
    const result = test(rule, states);
    if (result !== undefined) {
      return result;
    }
    const id = unique[at];
    for (const status of LESSON_STATUSES) {
      states.set(id, status);
      if (possible(at + 1)) {
        return true;
      }
      if (left < 0) {
        break;
      }
    }
    states.delete(id);
    return false;
  }
  if (possible(0)) {
    return;
  }
  return left < 0 ? 'complex' : 'impossible';
}
