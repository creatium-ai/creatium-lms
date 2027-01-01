import type { Asking } from './asking';
import { itemAt, placeOf } from './changes';
import { isPackage, needsUpload, type Draft, type DraftItem, type DraftModule } from './draft';

interface About {
  /** Left out once it was taken out. */
  module?: DraftModule;
  /** Left out for a question about the whole module. */
  item?: DraftItem;
  /** It was about a lesson that is not there any more. */
  isGone?: boolean;
}

/** What a dialog asks about: a module, or a lesson with the module it is in. */
export function askedAbout(draft: Draft, asking: Asking): About {
  const moduleAt = (key: string | undefined) => draft.find((module) => module.key === key);
  switch (asking.kind) {
    case 'write':
    case 'add':
      return { module: moduleAt(asking.moduleKey) };
    case 'remove_module':
    case 'hide_module':
    case 'module_settings':
      return { module: moduleAt(asking.key) };
    default: {
      const item = itemAt(draft, asking.key);
      return { module: moduleAt(placeOf(draft, asking.key)?.moduleKey), item, isGone: !item };
    }
  }
}

/** A lesson that people may have signed up for. */
export const isSavedSession = ({ id, content }: DraftItem): boolean =>
  id !== null && content.kind === 'session';

/** Uploads, saved packages and classroom sessions, and lessons that learners opened. */
export const asksFirst = (item: DraftItem): boolean =>
  needsUpload(item) ||
  item.started ||
  isSavedSession(item) ||
  (item.id !== null && isPackage(item.content));
