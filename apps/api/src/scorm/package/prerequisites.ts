import { MAX_COURSE_ITEMS } from '@open-lms/contracts';
import { scorm } from '@open-lms/standards';
import { withAllBelow } from './lessons.js';
import type { Lesson } from './manifest.js';
import { shortTitle } from './title.js';

const reasons = {
  syntax: 'the rule is written incorrectly',
  status: 'the status is unknown',
  type: 'the script type is not supported',
  depth: 'the rule is nested too deeply',
  length: 'the rule is too long',
  duplicate: 'a lesson appears twice in a set',
  complex: 'the rule is too complex to check',
  impossible: 'the conditions cannot all be met',
  unknown: 'a lesson is missing',
  hidden: 'a lesson was hidden and left out',
  self: 'the lesson would wait for itself',
  cycle: 'the lessons would wait for each other',
  folder: 'a folder has no status of its own',
};
type Problem = keyof typeof reasons;
type Rule = scorm.Prerequisite;
type Item = scorm.Scorm12Item;
type Outcome = { rule: Rule } | { reason: Problem };
type Members = Map<string, string[]>;

function expand(rule: Rule, folders: Members): Rule {
  if ('not' in rule) {
    return { not: expand(rule.not, folders) };
  }
  if ('of' in rule) {
    return { ...rule, of: rule.of.map((child) => expand(child, folders)) };
  }
  const ids = folders.get(rule.id);
  return ids ? { minimum: ids.length, of: ids.map((id) => ({ id })) } : rule;
}

function folderStatus(rule: Rule, folders: Members): boolean {
  if ('not' in rule) {
    return folderStatus(rule.not, folders);
  }
  if ('of' in rule) {
    return rule.of.some((child) => folderStatus(child, folders));
  }
  return !!rule.status && folders.has(rule.id);
}

interface Context {
  budget: { remaining: number; references: number; characters: number };
  folders: Members;
  visible: Set<string>;
  known: Set<string>;
}

function check(source: scorm.Scorm12Prerequisites, id: string, context: Context): Outcome {
  if (source.type !== 'aicc_script') {
    return { reason: 'type' };
  }
  // A package full of individually valid rules can still exhaust the request.
  if (source.script.length > context.budget.characters) {
    return { reason: 'complex' };
  }
  context.budget.characters -= source.script.length;
  const parsed = scorm.parsePrerequisite(source.script);
  if (!parsed.ok) {
    return parsed;
  }
  return resolved(parsed.rule, id, context);
}
function resolved(parsed: Rule, id: string, { folders, known, visible, budget }: Context): Outcome {
  if (folderStatus(parsed, folders)) {
    return { reason: 'folder' };
  }
  const size = scorm
    .identifiersIn(parsed)
    .reduce((sum, key) => sum + (folders.get(key)?.length ?? 1), 0);
  if (size > 512 || size > budget.references) {
    return { reason: 'complex' };
  }
  budget.references -= size;
  const rule = expand(parsed, folders);
  for (const key of scorm.identifiersIn(rule)) {
    if (key === id) {
      return { reason: 'self' };
    }
    if (!known.has(key)) {
      return { reason: 'unknown' };
    }
    if (!visible.has(key)) {
      return { reason: 'hidden' };
    }
  }
  const reason = scorm.impossibleRule(rule, budget);
  return reason ? { reason } : { rule };
}

function cyclic(id: string, edges: Members) {
  const todo = [...(edges.get(id) ?? [])];
  const seen = new Set<string>();
  while (todo.length) {
    const next = todo.pop()!;
    if (next === id) {
      return true;
    }
    if (!seen.has(next)) {
      seen.add(next);
      todo.push(...(edges.get(next) ?? []));
    }
  }
  return false;
}

const warning = (title: string, reason: Problem) =>
  'prerequisite:We cannot follow the rule for "' +
  shortTitle(title) +
  '" because ' +
  reasons[reason] +
  '.';

function contextOf(items: Item[], lessons: Lesson[]): Context {
  const folders: Members = new Map();
  const known = new Set<string>();
  const below: Members = new Map();
  for (const item of items.slice().reverse()) {
    const children = item.children.flatMap((child) => below.get(child.identifier) ?? []);
    if (item.scormType === 'sco') {
      known.add(item.identifier);
      below.set(item.identifier, [item.identifier, ...children]);
    } else if (children.length) {
      folders.set(item.identifier, children);
      below.set(item.identifier, children);
    }
  }
  return {
    budget: { remaining: 200000, references: 16384, characters: 65536 },
    folders,
    known,
    visible: new Set(lessons.map((l) => l.itemIdentifier)),
  };
}

/** Validate the whole graph before attaching any rule. A broken edge cannot create a cycle. */
export function addRules(roots: readonly Item[], lessons: Lesson[]): string[] {
  const items = roots.flatMap((item) => withAllBelow(item));
  if (!items.some((item) => item.prerequisites)) {
    return [];
  }
  // A manifest may be far larger than a course. Never build that graph.
  if (lessons.length > MAX_COURSE_ITEMS) {
    return ['prerequisite:This package has too many lessons to check its rules.'];
  }
  const context = contextOf(items, lessons);
  const { rules, edges, notes } = collect(items, context);
  for (const lesson of lessons) {
    const { itemIdentifier: identifier, title } = lesson;
    const outcome = rules.get(identifier);
    lesson.lessonOrder = { identifier };
    if (!outcome) {
      continue;
    }
    const problem = problemOf(outcome, identifier, edges);
    const message = problem
      ? warning(title, problem)
      : 'prerequisite:We follow the rule for "' + title + '".';
    notes.push(message);
    lesson.lessonOrder.note = message.slice('prerequisite:'.length);
    if (!problem && 'rule' in outcome) {
      lesson.lessonOrder.rule = outcome.rule;
    }
  }
  return notes;
}

function problemOf(outcome: Outcome, id: string, edges: Members): Problem | undefined {
  if ('reason' in outcome) {
    return outcome.reason;
  }
  return cyclic(id, edges) ? 'cycle' : undefined;
}

function collect(items: Item[], context: Context) {
  const rules = new Map<string, Outcome>();
  const edges: Members = new Map();
  const notes: string[] = [];
  for (const { identifier: id, title, prerequisites } of items) {
    if (!prerequisites) {
      continue;
    }
    if (!context.visible.has(id)) {
      notes.push(warning(title, context.known.has(id) ? 'hidden' : 'folder'));
      continue;
    }
    const result = check(prerequisites, id, context);
    rules.set(id, result);
    if ('rule' in result) {
      edges.set(id, [...new Set(scorm.identifiersIn(result.rule))]);
    }
  }
  return { rules, edges, notes };
}
