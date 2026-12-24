'use client';

import { ChevronDownIcon } from '@open-lms/maker-ui';
import { useId, useState, type JSX, type ReactNode } from 'react';
import { kindLabel } from '../_copy/courses';
import { defaultPictureOf } from '../_cover/picture';
import type { CurriculumItem, CurriculumModule } from './course-modules';
import { KindIcon } from './KindIcon';
import { EmptyModule } from './module-styles';
import { NewTabName } from './NewTabName';
import * as S from './outline-styles';

const COPY = {
  empty: 'Nothing in this course yet.',
  emptyModule: 'Nothing in this module yet.',
  newTab: ' (opens in a new tab)',
} as const;

const itemsText = (count: number): string => (count === 1 ? '1 item' : `${count} items`);

function Item({ item }: { item: CurriculumItem }): JSX.Element {
  const type = kindLabel(item.kind);
  return (
    <S.Item>
      <S.Thumb src={defaultPictureOf(item.name)} alt="" />
      <S.ItemText>
        {item.href ? (
          <S.ItemLink
            href={item.href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`${item.name}${COPY.newTab}`}
          >
            <NewTabName name={item.name} />
          </S.ItemLink>
        ) : (
          <S.ItemName>{item.name}</S.ItemName>
        )}
        {item.description ? <S.Soft>{item.description}</S.Soft> : null}
        <S.Soft>
          <S.TypeInLine>{type} · </S.TypeInLine>
          {item.about}
        </S.Soft>
      </S.ItemText>
      <S.TypeColumn>
        <KindIcon kind={item.kind} />
        {type}
      </S.TypeColumn>
    </S.Item>
  );
}

/** One module, closed until it is asked for. What has no name of its own, or stands alone, is open. */
function Module({
  module,
  place,
  alone,
}: {
  module: CurriculumModule;
  place: number;
  alone: boolean;
}) {
  const { title, items } = module;
  const list = useId();
  const [open, setOpen] = useState(alone);
  const isOpen = open || title === null;
  return (
    <S.Module>
      {title === null ? null : (
        <S.ModuleName>
          <S.ModuleToggle
            type="button"
            aria-expanded={isOpen}
            aria-controls={list}
            onClick={() => setOpen(!open)}
          >
            <S.ModulePlace>{`Module ${place}`}</S.ModulePlace>
            <span>{title}</span>
            <S.ModuleCount>{itemsText(items.length)}</S.ModuleCount>
            <ChevronDownIcon />
          </S.ModuleToggle>
        </S.ModuleName>
      )}
      <S.ModuleBody id={list} hidden={!isOpen} data-named={title !== null}>
        <S.Items>
          {items.map((item) => (
            <Item key={item.key} item={item} />
          ))}
        </S.Items>
        {items.length === 0 ? <EmptyModule>{COPY.emptyModule}</EmptyModule> : null}
      </S.ModuleBody>
    </S.Module>
  );
}

export interface CurriculumProps {
  modules: readonly CurriculumModule[];
  /** The id of the heading that names it. */
  labelledBy: string;
  /** Said in place of the modules when they are not known. */
  problem?: ReactNode;
}

/** What the course is made of: one card for each module, which opens to its items in order. */
export function Curriculum({ modules, labelledBy, problem }: CurriculumProps): JSX.Element {
  return (
    <S.Modules aria-labelledby={labelledBy}>
      {problem}
      {modules.length === 0 && !problem ? (
        <S.Empty>
          <S.Soft>{COPY.empty}</S.Soft>
        </S.Empty>
      ) : null}
      {modules.map((module, index) => (
        <Module key={module.key} module={module} place={index + 1} alone={modules.length === 1} />
      ))}
    </S.Modules>
  );
}
