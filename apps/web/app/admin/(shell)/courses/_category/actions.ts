'use server';

import {
  categoriesInUse,
  redrawCategories,
  renameCategory,
  type CategoryInUse,
  type RenameResult,
} from './rename';

// Server actions, so Next.js checks that a call comes from this site before they run. The
// arguments are typed for the screen only: they are read again as untrusted input.
export async function categoriesInUseAction(): Promise<CategoryInUse[] | null> {
  return categoriesInUse();
}

export async function renameCategoryAction(input: unknown): Promise<RenameResult> {
  return renameCategory(input);
}

export async function redrawCategoriesAction(): Promise<void> {
  redrawCategories();
}
