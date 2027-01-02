import { z } from 'zod';
import { Category } from './courses/course.js';
import { pageOf, PageQuery } from './courses/paging.js';
import { DueDate } from './due-date.js';
import { MEMBER_TARGETS, NAMED_MEMBER_TARGETS } from './enrolment-rules.js';

const Count = z.int().min(0);

/** Which category, and who gets every published course of it, now and later. */
export const CategoryRuleCountBody = z.strictObject({
  category: Category.min(1),
  target: z.discriminatedUnion('kind', [...MEMBER_TARGETS]),
});
export type CategoryRuleCountBody = z.infer<typeof CategoryRuleCountBody>;

export const NewCategoryRuleBody = CategoryRuleCountBody.extend({ due: DueDate.optional() });
export type NewCategoryRuleBody = z.infer<typeof NewCategoryRuleBody>;

export const CategoryRuleParams = z.object({ ruleId: z.guid().toLowerCase() });
export const CategoryRulesQuery = PageQuery;

export const CategoryRule = z.object({
  id: z.guid(),
  category: z.string(),
  target: z.discriminatedUnion('kind', [...NAMED_MEMBER_TARGETS]),
  due: DueDate,
  /** How many published courses are in the category. */
  courses: Count,
  createdAt: z.iso.datetime(),
});
export type CategoryRule = z.infer<typeof CategoryRule>;

/** `created` is false when they had this category already and nothing changed. */
export const CategoryRuleSaved = CategoryRule.extend({ created: z.boolean() });
export type CategoryRuleSaved = z.infer<typeof CategoryRuleSaved>;

export const CategoryRulesPage = pageOf(CategoryRule);
export type CategoryRulesPage = z.infer<typeof CategoryRulesPage>;

/** What saving would do now. `assigned`: these people have the category already. */
export const CategoryRuleCount = z.object({
  courses: Count,
  people: Count,
  assigned: z.object({ due: DueDate }).optional(),
});
export type CategoryRuleCount = z.infer<typeof CategoryRuleCount>;
