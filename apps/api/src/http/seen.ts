/** When what the admin saw was saved; null for nothing there, undefined when they did not say. */
export function seenOf({ savedAt }: { savedAt?: string }): Date | null | undefined {
  if (savedAt === undefined) {
    return undefined;
  }
  return savedAt === 'none' ? null : new Date(savedAt);
}
