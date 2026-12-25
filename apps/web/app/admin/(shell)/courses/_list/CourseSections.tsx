'use client';

import { ArrowRightIcon, Button } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { SectionHead, SectionTitle, SeeAll } from '../../../_ui/home-styles';
import { RENAME_COPY, renameTitle } from '../_category/category-copy';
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
}

/** The first courses of each category under its name, with the way to the rest. */
export function CourseSections(props: CourseSectionsProps): JSX.Element {
  const { sections, state, base, busy, hrefOf, textOf, onRename } = props;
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
                  <Button
                    variant="tertiary"
                    size="sm"
                    aria-label={renameTitle(category)}
                    onClick={() => onRename(category)}
                  >
                    {RENAME_COPY.rename}
                  </Button>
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
