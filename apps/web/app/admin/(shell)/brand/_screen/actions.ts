'use server';

import { changeLook, changePicture, changeTheme, type BrandResult } from './change';

// Server actions, so Next.js checks that a call comes from this site before it runs.
export async function changeLookAction(
  input: unknown,
  expectedOther?: string,
): Promise<BrandResult> {
  return changeLook(input, expectedOther);
}

export async function changePictureAction(
  kind: unknown,
  input: unknown,
  version?: unknown,
): Promise<BrandResult> {
  return changePicture(kind, input, version);
}

export async function changeThemeAction(theme: unknown): Promise<BrandResult> {
  return changeTheme(theme);
}
