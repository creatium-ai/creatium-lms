// The rules of the mock API that give a whole category (apps/api/src/routes/category-rules.ts).
// A course that joins a category after its rule was made gets nothing here: no journey needs that.
import { randomUUID } from 'node:crypto';
import type { CategoryRule, NewCategoryRuleBody } from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import { covered, createRule, deleteRule, named, type RuleBook } from './enrolment-rules.ts';

const rulesByToken = new Map<string, CategoryRule[]>();
const CREATED = 201;

function rulesOf({ token }: RuleBook): CategoryRule[] {
  const rules = rulesByToken.get(token) ?? [];
  rulesByToken.set(token, rules);
  return rules;
}

const inIt = ({ courses }: RuleBook, category: string) =>
  courses.filter(
    (course) => course.published && course.category?.toLowerCase() === category.toLowerCase(),
  );

const sameRule = (
  book: RuleBook,
  { category, target }: Pick<CategoryRule, 'category' | 'target'>,
) =>
  rulesOf(book).find(
    (rule) => rule.category === category && JSON.stringify(rule.target) === JSON.stringify(target),
  );

export const listCategoryRules = (book: RuleBook): Answer => ({
  status: 200,
  body: { items: rulesOf(book), nextCursor: null },
});

export function countCategoryRule(book: RuleBook, body: unknown): Answer {
  const { category, target } = body as NewCategoryRuleBody;
  const known = named(book, target);
  if (!known || !book.courses.some((course) => course.category === category)) {
    return failure('not_found');
  }
  const same = sameRule(book, { category, target: known });
  const counts = {
    courses: inIt(book, category).length,
    people: covered(book.token, target).length,
    ...(same && { assigned: { due: same.due } }),
  };
  return { status: 200, body: counts };
}

export function createCategoryRule(book: RuleBook, body: unknown): Answer {
  const { category, target, due = { kind: 'none' } } = body as NewCategoryRuleBody;
  const known = named(book, target);
  if (!known) {
    return failure('not_found');
  }
  const same = sameRule(book, { category, target: known });
  if (same) {
    return { status: 200, body: { ...same, created: false } };
  }
  const courses = inIt(book, category);
  const rule: CategoryRule = {
    id: randomUUID(),
    category,
    target: known,
    due,
    courses: courses.length,
    createdAt: new Date().toISOString(),
  };
  rulesOf(book).push(rule);
  for (const { id } of courses) {
    createRule(book, id, { target, due });
    const made = book.rules.at(-1);
    if (made?.courseId === id) {
      made.category = category;
    }
  }
  return { status: CREATED, body: { ...rule, created: true } };
}

export function deleteCategoryRule(book: RuleBook, id: string | undefined): Answer {
  const rules = rulesOf(book);
  const gone = rules.find((rule) => rule.id === id);
  if (!gone) {
    return failure('not_found');
  }
  rules.splice(rules.indexOf(gone), 1);
  const given = book.rules.filter(
    (rule) =>
      rule.category === gone.category &&
      JSON.stringify(rule.target) === JSON.stringify(gone.target),
  );
  given.forEach((rule) => deleteRule(book, rule.courseId, rule.id));
  return { status: 204, body: null };
}
