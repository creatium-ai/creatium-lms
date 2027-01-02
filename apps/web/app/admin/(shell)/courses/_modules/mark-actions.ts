import { menuOf, type Desk } from './desk';
import { SAID } from './editor-copy';
import { hideActions } from './hide-actions';

/** What learners see of a lesson or a module, and what is written around it. */
export function markActions(desk: Desk) {
  const { act, ask, close } = desk;
  return {
    ...hideActions(desk),
    askText: (of: 'module' | 'item', key: string) => ask({ kind: 'text', of, key }),
    writeText: (of: 'module' | 'item', key: string, text: string | null) => {
      const said = text === null ? SAID.textRemoved : SAID.textSaved;
      act({ do: 'write_text', of, key, text }, said, menuOf(key));
      close();
    },
  };
}
