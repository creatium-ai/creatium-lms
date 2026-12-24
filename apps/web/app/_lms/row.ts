/** One LMS of the account, as it is shown to the person. */
export interface LmsRow {
  id: string;
  name: string;
  address: string | null;
  logo: string | null;
  /** The person's own roles there, in words. */
  role: string;
  /** They are an admin of the whole LMS. */
  runs: boolean;
  open: boolean;
}

/** How many they run. Null when there is none to count. */
export function runsText(items: readonly LmsRow[]): string | null {
  const count = items.filter(({ runs }) => runs).length;
  return count === 0 ? null : `Admin of ${count}`;
}

export const initialOf = (name: string): string => name.trim().charAt(0).toUpperCase();
