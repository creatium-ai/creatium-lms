import { oneOf } from './audit-roles.js';
import { CATEGORY_RULE_KINDS } from './schema/category-rules.js';

const MAX_CATEGORY = 60;

export function categoryName(value: unknown): string {
  if (typeof value !== 'string' || value === '' || [...value].length > MAX_CATEGORY) {
    throw new Error('audit: a category is recorded by its name');
  }
  return value;
}

/** A category has no id, so its name says which one it was. */
export type RuleOnCategory = { category: string; kind: (typeof CATEGORY_RULE_KINDS)[number] };

export const ruleOnCategory = ({ category, kind }: RuleOnCategory): RuleOnCategory => ({
  category: categoryName(category),
  kind: oneOf(CATEGORY_RULE_KINDS, kind, 'a rule kind'),
});
