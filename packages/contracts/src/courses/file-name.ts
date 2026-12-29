import { z } from 'zod';

export const MAX_FILE_NAME = 255;

const plainNameCharacter = (character: string): boolean => {
  const code = character.charCodeAt(0);
  return code >= 0x20 && code !== 0x7f && character !== '/' && character !== '\\';
};

/** The name of an uploaded file. It is only shown; slashes and control characters have no use. */
export const FileName = z
  .string()
  .trim()
  .min(1)
  .max(MAX_FILE_NAME)
  .refine((name) => [...name].every(plainNameCharacter), 'Give the file name without a path');
