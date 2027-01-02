import type { Asking } from './asking';
import type { Change } from './changes';
import type { Draft } from './draft';

/** The button of a row's menu, which gets the focus. */
export const menuOf = (key: string): string => `[data-menu="${key}"] button`;

/** What each thing that can be done to the modules is done with. */
export interface Desk {
  draft: Draft;
  apply: (change: Change) => void;
  /** Makes a change, says it, and names what gets the focus. */
  act: (change: Change, message: string, focus: string) => void;
  /** Says what was done outside the draft, and names what gets the focus. */
  tell: (message: string, focus: string) => void;
  ask: (asking: Asking) => void;
  close: () => void;
}
