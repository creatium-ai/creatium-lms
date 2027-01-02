import type { PageBodyProps } from '../../_page/PageBody';

/** A written lesson: its address, and its words as they were sent. */
export interface Explained extends Pick<PageBodyProps, 'doc'> {
  at: string;
}

/**
 * Each explanation is paid for, so it is asked for once while the site stays open in the browser.
 * A lesson that was changed since is explained anew.
 */
const known = new Map<string, { words: string; paragraphs: readonly string[] }>();

export function kept({ at, doc }: Explained): readonly string[] | undefined {
  const found = known.get(at);
  return found?.words === JSON.stringify(doc) ? found.paragraphs : undefined;
}

export const keep = ({ at, doc }: Explained, paragraphs: readonly string[]): void =>
  void known.set(at, { words: JSON.stringify(doc), paragraphs });
