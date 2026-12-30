import type { ElementType, KeyboardEvent, MouseEvent, ReactNode, Ref } from 'react';

export interface MenuItemEntry {
  kind?: 'item';
  id: string;
  /** Visible text; also what typeahead matches. */
  label: string;
  /** Decorative icon before the label. */
  icon?: ReactNode;
  /** Destructive action (archive, delete): drawn in the error colour. */
  danger?: boolean;
  /** Shown but skipped by arrows and typeahead; clicks do nothing. */
  disabled?: boolean;
  /** A short caption under the label, such as why the item is disabled; read after the label. */
  hint?: string;
  /** One of several choices: true for the one that holds. It is drawn with a check. */
  checked?: boolean;
  /** Makes the item a real link (open in a new tab, copy the address), drawn through `linkComponent`. */
  href?: string;
  onSelect?: () => void;
}

export interface MenuDividerEntry {
  kind: 'divider';
  id: string;
}

/** Plain text inside the list, such as the signed-in person's name; not focusable or clickable. */
export interface MenuLabelEntry {
  kind: 'label';
  id: string;
  label: string;
}

/** Names the entries after it, up to the next heading, as one group; not focusable or clickable. */
export interface MenuHeadingEntry {
  kind: 'heading';
  id: string;
  label: string;
}

export type MenuEntry = MenuItemEntry | MenuDividerEntry | MenuLabelEntry | MenuHeadingEntry;

/** Props a custom trigger must spread onto its button. */
export interface MenuTriggerProps {
  ref: Ref<HTMLButtonElement>;
  id: string;
  'aria-haspopup': 'menu';
  'aria-expanded': boolean;
  'aria-controls': string | undefined;
  disabled?: boolean;
  onClick: (event: MouseEvent<HTMLButtonElement>) => void;
  onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
}

export interface MenuProps {
  /** Accessible name of the default "more" trigger, such as "Actions for Riverside Middle". */
  label: string;
  items: readonly MenuEntry[];
  /** Element for items with an `href`, such as a router Link. Defaults to `a`. */
  linkComponent?: ElementType;
  /** Custom trigger; spread the props onto a Button or IconButton. Defaults to a ghost "more" IconButton. */
  renderTrigger?: (props: MenuTriggerProps) => ReactNode;
  /** v14 `.mh` heading above the items, such as the row's name and email. */
  header?: { title: ReactNode; caption?: ReactNode };
  /** Defaults to bottom-end (row actions sit at the right edge); right-end opens beside a side rail. */
  placement?: 'bottom-end' | 'bottom-start' | 'right-end';
  /** Pixels between the trigger and the menu. Defaults to 4; more clears the edge of a rail. */
  distance?: number;
  onOpenChange?: (open: boolean) => void;
  /** Disables the trigger, for example while a change from this menu is still saving. */
  disabled?: boolean;
}
