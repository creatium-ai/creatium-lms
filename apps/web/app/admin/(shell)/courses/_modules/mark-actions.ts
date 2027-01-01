import type { Home } from './changes';
import { menuOf, type Desk } from './desk';
import { calledIn, type DraftItem, type DraftModule } from './draft';
import { SAID } from './editor-copy';

/** What learners see of a lesson or a module, and what is written around it. */
export function markActions({ draft, act, ask, close }: Desk) {
  const hide = (of: 'module' | 'item', hidden: boolean, { key, title }: Home) =>
    act({ do: 'hide', of, key, hidden }, (hidden ? SAID.hidden : SAID.shown)(title), menuOf(key));
  return {
    hideModule: (module: DraftModule, hidden: boolean) =>
      hide('module', hidden, { key: module.key, title: calledIn(draft, module) }),
    hideItem: (item: DraftItem, hidden: boolean) => hide('item', hidden, item),
    askText: (of: 'module' | 'item', key: string) => ask({ kind: 'text', of, key }),
    writeText: (of: 'module' | 'item', key: string, text: string | null) => {
      const said = text === null ? SAID.textRemoved : SAID.textSaved;
      act({ do: 'write_text', of, key, text }, said, menuOf(key));
      close();
    },
  };
}
