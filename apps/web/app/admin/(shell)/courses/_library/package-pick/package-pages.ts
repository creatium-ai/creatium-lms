import type { RemotePage, RemotePageRequest } from '@open-lms/maker-ui';
import { packageInfo, type PackageChoice } from '../package-label';

export type PackageKind = 'scorm' | 'cmi5';

interface Question {
  kind: PackageKind;
  search: string;
  cursor: string | null;
}

export type LoadPackagePage = (
  question: Question,
  signal: AbortSignal,
) => Promise<{ items: PackageChoice[]; next: string | null }>;

/** The picker has numbered controls. It asks the library with the cursor it received. */
export function packagePages(kind: PackageKind, load: LoadPackagePage) {
  let search: string | undefined;
  const cursors = new Map<number, string>();
  return async ({ query, page, signal }: RemotePageRequest): Promise<RemotePage> => {
    if (query !== search || page === 1) {
      search = query;
      cursors.clear();
    }
    const cursor = page === 1 ? null : cursors.get(page);
    if (cursor === undefined) {
      throw new Error('The previous package page is no longer available');
    }
    const { items, next } = await load({ kind, search: query, cursor }, signal);
    signal.throwIfAborted();
    if (next === null) {
      cursors.delete(page + 1);
    } else {
      cursors.set(page + 1, next);
    }
    return {
      options: items.map((item) => ({ value: item.id, label: packageInfo(item, item.title) })),
      hasMore: next !== null,
    };
  };
}
