'use client';

import { ArrowRightIcon } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { SectionHead, SectionTitle, SeeAll } from '../../../_ui/home-styles';
import { RENAME_COPY, renameTitle } from '../_category/category-copy';
import { assignCategoryName, CATEGORY_COPY } from '../_category-rules/copy';
import type { CourseCard } from '../_course/model';
import { LIST_COPY as C, sectionCount } from '../_copy/courses';
import { CourseGrid } from './CourseGrid';
import { listHref, withFilters, type ListState } from './list-state';
import type { CourseSection } from './load';
import * as S from './styles';
import type { TextOf } from './useCardText';

export interface CourseSectionsProps {
  sections: readonly CourseSection[];
  state: ListState;
  base: string;
  busy: boolean;
  hrefOf: (course: CourseCard) => string;
  textOf: TextOf;
  onRename: (category: string) => void;
  /** Left out for a person who may not assign courses. */
  onAssign?: (category: string) => void;
}

type CategoryActionsProps = Pick<CourseSectionsProps, 'onRename' | 'onAssign'> & {
  category: string;
};

const CategoryActions = ({ category, onRename, onAssign }: CategoryActionsProps): JSX.Element => (
  <>
    <S.Rename
      variant="tertiary"
      size="sm"
      aria-label={renameTitle(category)}
      onClick={() => onRename(category)}
    >
      {RENAME_COPY.rename}
    </S.Rename>
    {onAssign ? (
      <S.Rename
        variant="tertiary"
        size="sm"
        aria-label={assignCategoryName(category)}
        onClick={() => onAssign(category)}
      >
        {CATEGORY_COPY.save}
      </S.Rename>
    ) : null}
  </>
);

/** The first courses of each category under its name, with the way to the rest. */
export function CourseSections(props: CourseSectionsProps): JSX.Element {
  const { sections, state, base, busy, hrefOf, textOf, onRename, onAssign } = props;
  return (
    <S.Sections>
      {sections.map(({ category, count, courses }) => {
        const name = category ?? C.noCategory;
        return (
          <S.Section key={category ?? ''} aria-label={name}>
            <SectionHead>
              <S.SectionName>
                <SectionTitle>{name}</SectionTitle>
                <S.Count>{sectionCount(count)}</S.Count>
                {category === null ? null : (
                  <CategoryActions {...{ category, onRename, onAssign }} />
                )}
              </S.SectionName>
              {count > courses.length || count > S.WIDE_COLUMNS ? (
                <SeeAll
                  href={listHref(withFilters(state, { category: category ?? '' }), base)}
                  aria-label={`${C.seeAll}: ${name}`}
                >
                  {C.seeAll}
                  <ArrowRightIcon size={16} />
                </SeeAll>
              ) : null}
            </SectionHead>
            <CourseGrid oneRow label={name} {...{ courses, busy, hrefOf, textOf }} />
          </S.Section>
        );
      })}
    </S.Sections>
  );
}
