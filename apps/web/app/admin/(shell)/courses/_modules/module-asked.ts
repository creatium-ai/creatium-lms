import { itemAt, placeOf } from './changes';
import type { Draft, DraftItem, DraftModule } from './draft';
import type { Asking } from './useEditor';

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
    case 'module_settings':
      return { module: moduleAt(asking.key) };
    default: {
      const item = itemAt(draft, asking.key);
      return { module: moduleAt(placeOf(draft, asking.key)?.moduleKey), item, isGone: !item };
    }
  }
}
