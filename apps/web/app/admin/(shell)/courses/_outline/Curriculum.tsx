'use client';

import { ChevronDownIcon } from '@open-lms/maker-ui';
import { Fragment, useId, useState, type JSX, type ReactNode } from 'react';
import { moduleName, placeName } from '../../../../_api/module-name';
import { usePageLms } from '../../../../_lms/use-page-lms';
import { forLms } from '../../../../_lms/page-param';
import { VisuallyHidden } from '../../../_ui/parts';
import { AddonIcon } from '../_addons/AddonIcon';
import { useAddonOf, type LessonAddon } from '../_addons/LessonAddons';
import { itemLabel } from '../_copy/courses';
import type { CurriculumItem, CurriculumModule } from './course-modules';
import { LessonPreview } from './LessonPreview';
import { OpeningLine } from '../_modules/OpeningLine';
import { partsOf, PartsContext } from '../_modules/parts';
import { moduleLine } from './module-line';
import { EmptyModule } from './module-styles';
import { NewTabName } from './NewTabName';
import * as S from './outline-styles';
import * as R from './rows-styles';

const COPY = {
  empty: 'Nothing in this course yet.',
  emptyModule: 'Nothing in this module yet.',
  hidden: 'Hidden',
  newTab: ' (opens in a new tab)',
} as const;

const DOT = ' \u00b7 ';

/** All its lessons, and how many of them are optional. */
function LessonCount({ items, hidden, opens }: Omit<CurriculumModule, 'key' | 'title'>) {
  const lessons = items.length === 1 ? 'lesson' : 'lessons';
  const optional = items.filter((item) => item.optional).length;
  const before = hidden ? COPY.hidden + DOT : '';
  if (optional > 0 && optional === items.length) {
    return (
      <S.ModuleCount>
        {before}
        <OpeningLine opens={opens} after={DOT} />
        {`${optional} optional ${lessons}`}
      </S.ModuleCount>
    );
  }
  return (
    <S.ModuleCount>
      {before}
      <OpeningLine opens={opens} after={DOT} />
      {`${items.length} ${lessons}`}
      {optional > 0 ? <S.OptionalCount>{`, ${optional} optional`}</S.OptionalCount> : null}
    </S.ModuleCount>
  );
}

/** A card for each module, or numbered lines on the page itself. */
type Look = 'cards' | 'rows';

function ItemName({ item, quiet }: { item: CurriculumItem; quiet?: boolean }): JSX.Element {
  const lms = usePageLms();
  return item.href ? (
    <S.ItemLink
      data-quiet={quiet || undefined}
      // An uploaded file is on this site, so its address names the LMS.
      href={item.href.startsWith('/') ? forLms(item.href, lms) : item.href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`${item.name}${COPY.newTab}`}
    >
      <NewTabName name={item.name} />
    </S.ItemLink>
  ) : (
    <S.ItemName data-quiet={quiet || undefined}>{item.name}</S.ItemName>
  );
}

interface ItemProps {
  item: CurriculumItem;
  look: Look;
  /** Its module is hidden, so it is as well. */
  inHidden?: boolean;
}

/** An add-on is called by its own name. */
const typeOf = (item: CurriculumItem, addon?: LessonAddon): string =>
  addon ? addon.name : itemLabel(item);

function Item({ item, look, inHidden }: ItemProps): JSX.Element {
  const addon = useAddonOf(item.toolId);
  const type = typeOf(item, addon);
  const Sign = look === 'rows' ? R.Kind : S.KindTile;
  return (
    <S.Item>
      <Sign>
        <AddonIcon addon={addon} kind={item.activity ?? item.kind} />
      </Sign>
      <S.ItemText>
        <ItemName item={item} quiet={item.hidden ?? inHidden} />
        {item.description ? <S.Description>{item.description}</S.Description> : null}
        <S.Soft>
          <S.TypeInLine data-type>{type} · </S.TypeInLine>
          {item.hidden && <span>{COPY.hidden + DOT}</span>}
          {item.optional && <span>Optional{DOT}</span>}
          <OpeningLine opens={item.opens} after={DOT} />
          {item.about}
        </S.Soft>
        {item.preview && item.href ? (
          <LessonPreview name={item.name} url={item.href} wide={item.activity === 'video'} />
        ) : null}
      </S.ItemText>
      {look === 'rows' ? null : <S.TypeColumn>{type}</S.TypeColumn>}
    </S.Item>
  );
}

interface ModuleProps {
  module: CurriculumModule;
  /** Its number in the course. */
  place: number;
  alone: boolean;
  look: Look;
}

interface ToggleProps extends Omit<ModuleProps, 'alone'> {
  isOpen: boolean;
  controls: string;
  onToggle: () => void;
}

function ModuleHead({ module, place, look, isOpen, controls, onToggle }: ToggleProps): JSX.Element {
  const rows = look === 'rows';
  const Toggle = rows ? R.Toggle : S.ModuleToggle;
  const line = rows ? moduleLine(module) : null;
  const name = moduleName(module.title, place);
  const isPlace = name === placeName(place);
  return (
    <S.ModuleName>
      <Toggle
        data-quiet={module.hidden}
        type="button"
        aria-expanded={isOpen}
        aria-controls={controls}
        onClick={onToggle}
      >
        {rows ? (
          <>
            <R.Number aria-hidden>{place}</R.Number>
            {isPlace ? null : <VisuallyHidden>{`${placeName(place)}. `}</VisuallyHidden>}
          </>
        ) : (
          <S.ModulePlace>{placeName(place)}</S.ModulePlace>
        )}
        <span>
          {isPlace && !rows ? null : name}
          {line === null ? null : <R.Line>{line}</R.Line>}
        </span>
        <LessonCount {...module} />
        <ChevronDownIcon />
      </Toggle>
    </S.ModuleName>
  );
}

/** One module, closed until it is asked for. What has no name of its own, or stands alone, is open. */
function Module({ module, place, alone, look }: ModuleProps): JSX.Element {
  const { title, items } = module;
  const list = useId();
  const [open, setOpen] = useState(alone);
  const isOpen = open || title === null;
  const head = { module, place, look, isOpen, controls: list, onToggle: () => setOpen(!open) };
  const [Frame, Items] = look === 'rows' ? [R.Module, R.Items] : [S.Module, S.Items];
  return (
    <Frame>
      {title === null ? null : <ModuleHead {...head} />}
      <S.ModuleBody id={list} hidden={!isOpen} data-named={title !== null && look === 'cards'}>
        <Items>
          {items.map((item) => (
            <Fragment key={item.key}>
              {item.textAbove && <S.Between>{item.textAbove}</S.Between>}
              <Item item={item} look={look} inHidden={module.hidden} />
            </Fragment>
          ))}
          {module.textBelow && <S.Between>{module.textBelow}</S.Between>}
        </Items>
        {items.length === 0 ? <EmptyModule>{COPY.emptyModule}</EmptyModule> : null}
      </S.ModuleBody>
    </Frame>
  );
}

export interface CurriculumProps {
  modules: readonly CurriculumModule[];
  /** The id of the heading that names it. */
  labelledBy: string;
  /** Said in place of the modules when they are not known. */
  problem?: ReactNode;
  look?: Look;
}

/** What the course is made of: its modules, each of which opens to its items in order. */
export function Curriculum(props: CurriculumProps): JSX.Element {
  const { modules, labelledBy, problem, look = 'cards' } = props;
  const [Modules, Empty] = look === 'rows' ? [R.Modules, R.Empty] : [S.Modules, S.Empty];
  return (
    <PartsContext.Provider value={{ parts: partsOf(modules), choices: [] }}>
      <Modules aria-labelledby={labelledBy}>
        {problem}
        {modules.length === 0 && !problem ? (
          <Empty>
            <S.Soft>{COPY.empty}</S.Soft>
          </Empty>
        ) : null}
        {(problem ? [] : modules).map((module, index) => (
          <Module
            key={module.key}
            module={module}
            place={index + 1}
            alone={modules.length === 1}
            look={look}
          />
        ))}
      </Modules>
    </PartsContext.Provider>
  );
}
