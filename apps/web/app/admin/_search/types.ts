export type HitKind =
  'pages' | 'courses' | 'people' | 'groups' | 'teams' | 'library' | 'notifications';

/** One thing a search found, and the page it opens. */
export interface Hit {
  id: string;
  title: string;
  /** What tells it from another with the same name. */
  note?: string;
  href: string;
}

export interface HitGroup {
  kind: HitKind;
  hits: readonly Hit[];
  /** The full list with the same words, when there is more than is shown here. */
  more: string | null;
  /** This list could not be read, so nothing is known of it. */
  failed?: true;
}

/** Shorter words would find nearly everything. */
export const MIN_SEARCH = 2;
export const MAX_SEARCH = 100;
/** How many of a kind are shown. */
export const MOST_HITS = 5;
