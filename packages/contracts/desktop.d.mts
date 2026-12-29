/** Shared Node entry point for the desktop download route and the installed app. */
export function downloadName(
  company: string,
  home: string,
  extension: 'exe' | 'dmg',
): string | null;
export function downloadAddress(file: string, extension: 'exe' | 'dmg'): string | null;
export function setupAddress(value: unknown, local?: boolean): string | null;
