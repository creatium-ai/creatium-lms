'use client';

import { Lozenge } from '@open-lms/maker-ui';
import type { JSX, ReactNode } from 'react';
import type { Course } from '../../../../_api/course-shape';
import { STATE_COPY } from '../_copy/courses';
import { useCoursePicture } from '../_cover/useCoursePicture';
import type { ModulesView } from '../_modules/load';
import { factsOf } from '../_outline/DetailsCard';
import { EditLink } from '../_outline/details-styles';
import * as S from './hero-styles';
import { editPath, stateOf } from './model';
import { partsOf } from './SavedOutline';

const DETAILS = 'Course details';

interface CourseHeroProps {
  course: Course;
  content: ModulesView;
  /** What can be done with it. */
  children: ReactNode;
}

/** The top of a course's page: what it is, what is in it and what to do with it, beside its picture. */
export function CourseHero({ course, content, children }: CourseHeroProps): JSX.Element {
  const { title, description, category, thumbnailUrl } = course;
  const state = STATE_COPY[stateOf(course)];
  const facts = factsOf({ ...partsOf(course, content), status: '' });
  return (
    <S.Hero role="group" aria-label={DETAILS}>
      <S.Picture src={useCoursePicture({ title, thumbnailUrl })} alt="" />
      <S.About>
        <S.Tags>
          <Lozenge tone={state.tone}>{state.label}</Lozenge>
          {category === null ? null : <Lozenge tone="neutral">{category}</Lozenge>}
        </S.Tags>
        <S.Name>{title}</S.Name>
        {description?.trim() ? <S.Text>{description}</S.Text> : null}
        <S.Facts>
          {facts.map(([term, value]) => (
            <div key={term}>
              <dt>{term}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </S.Facts>
        <S.Actions>
          {children}
          <EditLink href={editPath(course.id)}>Edit details</EditLink>
        </S.Actions>
      </S.About>
    </S.Hero>
  );
}
