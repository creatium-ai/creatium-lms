import { expect, type Locator } from '@playwright/test';

type File = Exclude<Parameters<Locator['setInputFiles']>[0], string | readonly string[]>;

/** Picks a file until the page shows it: a form still getting ready does not hear the first time. */
export async function pickFile(input: Locator, file: File, shown: Locator): Promise<void> {
  await expect(async () => {
    await input.setInputFiles(file);
    await expect(shown).toBeVisible({ timeout: 2000 });
  }).toPass();
}
