const DEFAULT_HOURS = 12;
const MOST_HOURS = 7 * 24;

/**
 * MOVE_PAUSE_HOURS is how long a company may stay paused for its move. When it is over the company
 * opens again by itself.
 */
export function movePauseHours(env: Record<string, string | undefined>): number {
  const given = env.MOVE_PAUSE_HOURS;
  const hours = given ? Number(given) : DEFAULT_HOURS;
  if (!Number.isInteger(hours) || hours < 1 || hours > MOST_HOURS) {
    throw new Error(`MOVE_PAUSE_HOURS must be a whole number of hours from 1 to ${MOST_HOURS}`);
  }
  return hours;
}
