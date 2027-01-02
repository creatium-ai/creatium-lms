import type { Home } from './changes';
import { menuOf, type Desk } from './desk';
import { calledIn, type DraftItem, type DraftModule } from './draft';
import { SAID } from './editor-copy';
import { isSavedSession } from './module-asked';

/** The sessions that hiding this module takes out of sight. */
export const sessionsHidden = ({ items }: DraftModule): DraftItem[] =>
  items.filter((item) => !item.hidden && isSavedSession(item));

/** Out of sight for learners, or back in it. */
export function hideActions({ draft, act, ask, close }: Desk) {
  const hide = (of: 'module' | 'item', hidden: boolean, { key, title }: Home) => {
    act({ do: 'hide', of, key, hidden }, (hidden ? SAID.hidden : SAID.shown)(title), menuOf(key));
    close();
  };
  const hideModule = (module: DraftModule, hidden: boolean) =>
    hide('module', hidden, { key: module.key, title: calledIn(draft, module) });
  const hideItem = (item: DraftItem, hidden: boolean) => hide('item', hidden, item);
  return {
    hideModule,
    hideItem,
    /** Looks first whether people are signed up, when a classroom session goes out of sight. */
    startHideModule: (module: DraftModule, hidden: boolean) =>
      hidden && sessionsHidden(module).length > 0
        ? ask({ kind: 'hide_module', key: module.key })
        : hideModule(module, hidden),
    startHideItem: (item: DraftItem, module: DraftModule, hidden: boolean) =>
      hidden && !module.hidden && isSavedSession(item)
        ? ask({ kind: 'hide_item', key: item.key })
        : hideItem(item, hidden),
  };
}
