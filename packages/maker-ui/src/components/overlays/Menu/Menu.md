<!-- index: menu button; roving focus, typeahead, danger and disabled items -->

# Menu

Maker menu button (v14 `.menu`) for row actions. The default trigger is a ghost "more" IconButton.

```tsx
import { Menu } from '@open-lms/maker-ui';

<Menu
  label="Actions for Riverside Middle"
  header={{ title: 'Riverside Middle', caption: '864 learners' }}
  items={[
    { id: 'rename', label: 'Rename', onSelect: rename },
    { id: 'resend', label: 'Resend invite', disabled: true },
    { kind: 'divider', id: 'd1' },
    { id: 'archive', label: 'Archive school', danger: true, onSelect: confirmArchive },
  ]}
/>;
```

## Props

| Prop            | Type                                | Default        | Notes                                                                                                                          |
| --------------- | ----------------------------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `label`         | `string`                            | required       | name of the default trigger                                                                                                    |
| `items`         | `readonly MenuEntry[]`              | required       | items (`id`, `label`, `icon?`, `danger?`, `disabled?`, `hint?`, `checked?`, `href?`, `onSelect?`) or `{ kind: 'divider', id }` |
| `linkComponent` | `ElementType`                       | `'a'`          | draws the items with an `href`, such as a router Link                                                                          |
| `renderTrigger` | `(props: MenuTriggerProps) => Node` | "more" button  | spread the props onto a Button or IconButton                                                                                   |
| `header`        | `{ title, caption? }`               | none           | v14 `.mh`, outside the `role="menu"` list                                                                                      |
| `placement`     | `'bottom-end' \| 'bottom-start'`    | `'bottom-end'` | flips when there is no room; `'right-end'` opens beside a side rail                                                            |
| `distance`      | `number`                            | `4`            | pixels between the trigger and the menu; more clears the edge of a rail                                                        |
| `onOpenChange`  | `(open: boolean) => void`           | none           |                                                                                                                                |
| `disabled`      | `boolean`                           | `false`        | disables the trigger, e.g. while a change from this menu is saving                                                             |

## Behaviour

- Trigger: `aria-haspopup="menu"`, `aria-expanded`, `aria-controls` while open. Click, Enter, Space or ArrowDown open on the first item; ArrowUp on the last.
- Menu: `role="menu"` labelled by the trigger; items are `role="menuitem"`, dividers `role="separator"`.
- ArrowDown/ArrowUp wrap, Home/End jump; disabled items and dividers are skipped.
- `{ kind: 'heading', id, label }` is a small gray heading. The entries after it, up to the next heading, are a `role="group"` with its name. Keys skip it too.
- `{ kind: 'label', id, label }` is plain text in the list (`role="presentation"`), such as the signed-in person's name: skipped by arrows, Home/End and typeahead, and never selected.
- An item with `checked` set is one of several choices: `role="menuitemradio"` with `aria-checked`, and a check on the one that holds.
- Typeahead: typed letters jump to the next matching item; repeating a letter cycles; the query clears after 500ms.
- Select (click, Enter or Space) runs `onSelect`, closes and returns focus to the trigger first, so a dialog opened from `onSelect` returns there too.
- An item with an `href` is a real link: a modified click opens a new tab, and what holds links back on a page holds it too. Enter and Space follow it. A disabled one is no link.
- When something else takes the focus, such as a question that opens over the page, the menu closes; that dialog returns focus to the trigger.
- Escape closes with focus back on the trigger; an outside click closes without moving focus; Tab closes and moves on.
- Up to 680px high, and never higher than the window; longer lists scroll. Where it fits neither under nor over the trigger it moves over it.
- Registers as the top layer while open, so Escape inside a Dialog closes only the menu.

## Do

- Name the trigger with the row, such as "Actions for Riverside Middle".
- Put danger items last, after a divider.

## Don't

- Don't hide the only path to an action in a menu when there is room for a button.

## Examples

`menuExamples`: Row actions with header, Custom trigger.
