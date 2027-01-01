'use client';

import { MAX_TITLE_LENGTH } from '@open-lms/contracts';
import { Button, Menu, PlusIcon, type MenuEntry } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { moduleName, ownName } from '../../../../_api/module-name';
import { Between } from '../_outline/outline-styles';
import { useTakesPackages } from '../_package/PackagesStatus';
import type { DraftModule } from './draft';
import { EDITOR_COPY as C, LIMIT_COPY } from './editor-copy';
import * as S from './editor-styles';
import { Grip } from './Grip';
import { dropOf, hideEntry, ItemRow, liftOf, type RowProps } from './ItemRow';
import { isModuleFull } from './changes';
import { OpeningLine } from './OpeningLine';

export interface ModuleRowProps extends RowProps {
  module: DraftModule;
  /** Its number, from 1. */
  place: number;
  /** How many modules there are. */
  count: number;
  /** The course holds all it can. */
  isCourseFull: boolean;
}

function entriesOf({ module, place, count, editor }: ModuleRowProps): MenuEntry[] {
  const isOnly = count === 1 && module.items.length === 0;
  const move = (index: number) => editor.moveModule(module, index);
  return [
    {
      id: 'settings',
      label: C.moduleSettings,
      onSelect: () => editor.ask({ kind: 'module_settings', key: module.key }),
    },
    { kind: 'divider', id: 'moving' },
    { id: 'up', label: C.up, disabled: place === 1, onSelect: () => move(place - 2) },
    { id: 'down', label: C.down, disabled: place === count, onSelect: () => move(place) },
    { kind: 'divider', id: 'removing' },
    {
      id: 'text',
      label: C.textBelow(Boolean(module.textBelow)),
      disabled: module.items.length === 0 && !module.textBelow,
      onSelect: () => editor.askText('module', module.key),
    },
    hideEntry(module.hidden, (hidden) => editor.startHideModule(module, hidden)),
    {
      id: 'remove',
      label: C.remove,
      danger: true,
      disabled: isOnly,
      onSelect: () => editor.startRemoveModule(module),
    },
  ];
}

function NameField({ module, place, editor, busy }: ModuleRowProps): JSX.Element {
  const { key, title, hidden } = module;
  return (
    <S.NameField
      data-quiet={hidden || undefined}
      data-name={key}
      aria-label={C.moduleName(place)}
      placeholder={C.noName}
      value={title}
      maxLength={MAX_TITLE_LENGTH}
      autoComplete="off"
      disabled={busy}
      onChange={(event) => editor.renameModule(key, event.target.value)}
      // What counts as no name leaves the field empty, so that it says so.
      onBlur={() => (title && !ownName(title) ? editor.renameModule(key, '') : undefined)}
    />
  );
}

interface AddButtonProps {
  variant: 'primary' | 'secondary';
  row: ModuleRowProps;
}

function AddButton({ variant, row }: AddButtonProps): JSX.Element {
  const { module, place, editor, busy, isCourseFull } = row;
  return (
    <Button
      variant={variant}
      aria-label={C.addItemTo(moduleName(module.title, place))}
      disabled={busy || isCourseFull || isModuleFull(module)}
      onClick={() => editor.ask({ kind: 'add', moduleKey: module.key })}
    >
      {C.addItem}
    </Button>
  );
}

function Nothing(row: ModuleRowProps): JSX.Element {
  const takesPackages = useTakesPackages();
  return (
    <S.Empty {...dropOf(row.mark, row.module.key)}>
      <S.EmptyIcon size={44}>
        <PlusIcon />
      </S.EmptyIcon>
      <S.EmptyTitle>{C.emptyTitle}</S.EmptyTitle>
      <S.Soft>{C.emptyBody(takesPackages)}</S.Soft>
      <AddButton variant="primary" row={row} />
    </S.Empty>
  );
}

function Items(row: ModuleRowProps): JSX.Element {
  const { module, place } = row;
  const isFull = isModuleFull(module);
  return (
    <>
      <S.Items aria-label={C.moduleLabel(place, module.title)}>
        {module.items.map((item) => (
          <ItemRow key={item.key} {...row} item={item} />
        ))}
        {module.textBelow && <Between>{module.textBelow}</Between>}
      </S.Items>
      {isFull ? <S.Soft>{LIMIT_COPY.module}</S.Soft> : null}
      <S.FootAdd>
        <AddButton variant="secondary" row={row} />
      </S.FootAdd>
    </>
  );
}

/** One module: its name, its items in order, and what can be done with it. */
export function ModuleRow(props: ModuleRowProps): JSX.Element {
  const { module, place, start, drag, mark, busy } = props;
  const { key, items } = module;
  const isEmpty = items.length === 0;
  const isTarget = mark?.key === key && mark.side !== 'inside';
  return (
    <S.Module data-module={key} {...(isTarget ? dropOf(mark, key) : {})}>
      <S.ModuleCard {...liftOf(drag, key)}>
        <S.Head>
          <Grip of="module" onGrab={(event) => start(event, { of: 'module', key })} />
          <NameField {...props} />
          <S.HeadMenu data-menu={key}>
            {module.hidden ? <S.Soft>{C.hidden}</S.Soft> : null}
            <Menu
              label={C.moduleActions(place, module.title.trim())}
              items={entriesOf(props)}
              disabled={busy}
            />
          </S.HeadMenu>
        </S.Head>
        {module.opens ? (
          <S.Opens>
            <OpeningLine opens={module.opens} />
          </S.Opens>
        ) : null}
        {isEmpty ? <Nothing {...props} /> : <Items {...props} />}
      </S.ModuleCard>
    </S.Module>
  );
}
