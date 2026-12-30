// The same characters as `canBeSeen` in @open-lms/contracts; a test in the API keeps them equal.
const UNSEEN = /[\s\p{Cc}\p{Cs}\p{Default_Ignorable_Code_Point}\u2800]/gu;

/** Throw inside the write transaction, so that nothing of the change stays. */
export class UnseenNameError extends Error {
  /** `path`: where in the request the name is, such as `modules.0.title`. */
  constructor(readonly path: string) {
    super(`Nobody can see the name at ${path}`);
  }
}

/**
 * For a name that is changed. One from before the rule stays as long as it is sent back as it is:
 * whoever changes something else beside it does not have to rename it first.
 */
export function requireSeen(path: string, name?: string | null, was?: string | null): void {
  if (typeof name === 'string' && name !== was && name.replace(UNSEEN, '') === '') {
    throw new UnseenNameError(path);
  }
}
