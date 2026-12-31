'use client';

import type { OwnField } from '@open-lms/contracts';
import { Menu, type MenuEntry } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import * as Rows from '../../sign-in/_screen/styles';
import { actionsFor } from '../_copy/form';
import * as C from '../_copy/screen';

export interface FieldListProps {
  fields: readonly OwnField[];
  /** A change is on its way: the rows stay, dimmed. */
  busy: boolean;
  onMove: (id: string, by: -1 | 1) => void;
}

interface FieldRowProps {
  field: OwnField;
  items: MenuEntry[];
}

function FieldRow({ field, items }: FieldRowProps): JSX.Element {
  return (
    <Rows.Row data-field={field.id}>
      <Rows.TokenText>
        <Rows.Name data-name>{field.name}</Rows.Name>
        <Rows.Facts>
          <span>{C.holdsText(field)}</span>
          <span>{C.seenByText(field)}</span>
        </Rows.Facts>
      </Rows.TokenText>
      <Rows.RowActions>
        <Menu label={actionsFor(field.name)} items={items} />
      </Rows.RowActions>
    </Rows.Row>
  );
}

/** The company's own fields in their order, each with what can be done with it. */
export function FieldList({ fields, busy, onMove }: FieldListProps): JSX.Element {
  const last = fields.length - 1;
  const itemsOf = ({ id }: OwnField, place: number): MenuEntry[] => [
    { id: 'up', label: C.MENU.up, disabled: place === 0, onSelect: () => onMove(id, -1) },
    { id: 'down', label: C.MENU.down, disabled: place === last, onSelect: () => onMove(id, 1) },
  ];
  return (
    <Rows.ShortRows aria-label={C.LIST_LABEL} aria-busy={busy || undefined}>
      {fields.map((field, place) => (
        <FieldRow key={field.id} field={field} items={itemsOf(field, place)} />
      ))}
    </Rows.ShortRows>
  );
}
