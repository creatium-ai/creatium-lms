interface DueDays {
  dueAt: string | null;
  /** The soonest day a learning path asks for the course. */
  pathDueAt?: string | null;
}

/**
 * When a course has to be done: by its own date or by that of a learning path, the soonest. A
 * course's page and the person's calendar both ask here, so they cannot name two days.
 */
export const soonestDueAt = ({ dueAt, pathDueAt = null }: DueDays): string | null =>
  [dueAt, pathDueAt].filter((day) => day !== null).sort()[0] ?? null;
