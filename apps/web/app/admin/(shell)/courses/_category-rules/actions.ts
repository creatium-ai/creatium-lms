'use server';

import {
  countRule,
  removeRule,
  saveRule,
  type CountAnswer,
  type RemoveAnswer,
  type SaveAnswer,
} from './change';

export async function countCategoryAction(input: unknown): Promise<CountAnswer> {
  return countRule(input);
}

export async function saveCategoryAction(input: unknown): Promise<SaveAnswer> {
  return saveRule(input);
}

export async function removeCategoryAction(ruleId: unknown): Promise<RemoveAnswer> {
  return removeRule(ruleId);
}
