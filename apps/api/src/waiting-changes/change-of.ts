import { DraftChange } from '@open-lms/contracts';
import { type MadeFrom, type WaitingChangeRow } from '@open-lms/db';

/**
 * The change as it was asked for. Its revision of the modules is the one the row names: it goes
 * along when only the text of a page was changed since.
 */
export function changeOf({ change, modulesRevision }: WaitingChangeRow): DraftChange {
  const kept = DraftChange.parse(change);
  return 'revision' in kept.body && modulesRevision !== null
    ? ({ ...kept, body: { ...kept.body, revision: modulesRevision } } as DraftChange)
    : kept;
}

export function madeFrom({ kind, params, body }: DraftChange): MadeFrom {
  if (kind === 'details') {
    return { about: 'details', revision: body.detailsRevision };
  }
  if (kind === 'page') {
    return { about: 'page', pageId: params.pageId, revision: body.pageRevision };
  }
  return { about: 'outline', revision: body.revision };
}
