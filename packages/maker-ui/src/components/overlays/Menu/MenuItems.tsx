import { useEffect, useRef } from 'react';
import type { ElementType, JSX } from 'react';
import {
  MenuGroup,
  MenuHeading,
  MenuLabel,
  MenuList,
  MenuRow,
  MenuRowText,
  MenuSeparator,
} from './Menu.styles';
import type { MenuEntry, MenuItemEntry } from './Menu.types';
import type { MenuState } from './useMenu';
import { CheckIcon } from '../../../icons';

interface MenuItemsProps {
  items: readonly MenuEntry[];
  menu: MenuState;
  linkComponent: ElementType;
}

interface MenuItemRowProps {
  entry: MenuItemEntry;
  index: number;
  menu: MenuState;
  linkComponent: ElementType;
  rowRef: (node: HTMLElement | null) => void;
}

/** A real link for an item with an `href`; a disabled one leads nowhere. */
const hostOf = ({ href, disabled }: MenuItemEntry, linkComponent: ElementType) =>
  href === undefined || disabled ? { type: 'button' as const } : { as: linkComponent, href };

/** One `menuitem`, or `menuitemradio` for a choice; a hint is read after its label. */
function MenuItemRow({ entry, index, menu, linkComponent, rowRef }: MenuItemRowProps): JSX.Element {
  const labelId = `${menu.menuId}-${entry.id}-label`;
  const hintId = `${menu.menuId}-${entry.id}-hint`;
  return (
    <MenuRow
      {...hostOf(entry, linkComponent)}
      ref={rowRef}
      role={entry.checked === undefined ? 'menuitem' : 'menuitemradio'}
      aria-checked={entry.checked}
      tabIndex={-1}
      aria-disabled={entry.disabled || undefined}
      // WCAG 2.5.3: the name must hold all the row's visible text; IDREFs join with a space.
      aria-labelledby={entry.hint ? `${labelId} ${hintId}` : undefined}
      data-danger={entry.danger || undefined}
      data-hint={entry.hint ? true : undefined}
      onClick={() => menu.select(index)}
      onKeyDown={(event) => menu.onItemKeyDown(index, event)}
    >
      {entry.icon}
      <MenuRowText>
        <span id={labelId}>{entry.label}</span>
        {/* The grid hides this space, but text extraction (axe, copy) needs a word break. */}
        {entry.hint && ' '}
        {entry.hint && <small id={hintId}>{entry.hint}</small>}
      </MenuRowText>
      {entry.checked ? <CheckIcon size={16} /> : null}
    </MenuRow>
  );
}

const headingId = (menu: MenuState, id: string): string => `${menu.menuId}-${id}-heading`;

/** Where each part starts: the first entry, then every heading. */
const partsOf = (items: readonly MenuEntry[]): number[] =>
  items.flatMap((entry, index) => (index === 0 || entry.kind === 'heading' ? [index] : []));

/** One entry of the list: a separator, a line of text, a heading, or an item row. */
function menuEntry(
  entry: MenuEntry,
  index: number,
  { menu, linkComponent, rowRef }: Omit<MenuItemRowProps, 'entry' | 'index'>,
): JSX.Element {
  if (entry.kind === 'divider') {
    return <MenuSeparator key={entry.id} role="separator" />;
  }
  if (entry.kind === 'label') {
    return (
      <MenuLabel key={entry.id} role="presentation">
        {entry.label}
      </MenuLabel>
    );
  }
  if (entry.kind === 'heading') {
    return (
      <MenuHeading key={entry.id} id={headingId(menu, entry.id)} role="presentation">
        {entry.label}
      </MenuHeading>
    );
  }
  const row = { entry, index, menu, linkComponent, rowRef };
  return <MenuItemRow key={entry.id} {...row} />;
}

/** The `role="menu"` list; moves focus to the active item whenever it changes. */
export function MenuItems({ items, menu, linkComponent }: MenuItemsProps): JSX.Element {
  const list = useRef<HTMLDivElement>(null);
  const rows = useRef<(HTMLElement | null)[]>([]);
  const last = useRef(menu.active);
  // preventScroll as it opens: Popper may not have placed the list yet, so scrolling to it would
  // jump the page. After that, the item moved to may be out of a low window.
  useEffect(() => {
    const preventScroll = last.current === menu.active;
    last.current = menu.active;
    (rows.current[menu.active] ?? list.current)?.focus({ preventScroll });
  }, [menu.active]);
  return (
    <MenuList
      ref={list}
      id={menu.menuId}
      role="menu"
      aria-labelledby={menu.triggerId}
      tabIndex={-1}
      data-keyboard={menu.keyboard || undefined}
    >
      {partsOf(items).map((start, part, starts) => {
        const drawn = items.slice(start, starts[part + 1]).map((entry, offset) =>
          menuEntry(entry, start + offset, {
            menu,
            linkComponent,
            rowRef: (node) => {
              rows.current[start + offset] = node;
            },
          }),
        );
        const first = items[start];
        return first?.kind === 'heading' ? (
          <MenuGroup key={first.id} role="group" aria-labelledby={headingId(menu, first.id)}>
            {drawn}
          </MenuGroup>
        ) : (
          drawn
        );
      })}
    </MenuList>
  );
}
