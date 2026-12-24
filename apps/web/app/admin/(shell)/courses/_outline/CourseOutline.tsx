'use client';

import { useId, type JSX, type ReactNode } from 'react';
import { Curriculum, type CurriculumProps } from './Curriculum';
import { DetailsCard, type DetailsCardProps } from './DetailsCard';
import { Objectives } from './Objectives';
import { TitleRow } from './module-styles';
import * as S from './outline-styles';

export interface CourseOutlineProps extends DetailsCardProps, Pick<CurriculumProps, 'problem'> {
  /** The way to change what it is made of, for someone who can. */
  editContent?: ReactNode;
  /** Without the card of its details, where the page already leads with them. */
  alone?: boolean;
}

/**
 * A course at a glance: its curriculum, and its details beside it. The course's page and the last
 * step of a new course are both this, so what is previewed is what is there afterwards.
 */
export function CourseOutline(props: CourseOutlineProps): JSX.Element {
  const id = useId();
  const { alone, objectives = [] } = props;
  return (
    <S.Outline data-alone={alone || undefined} data-learned={objectives.length > 0 || undefined}>
      {alone ? null : <DetailsCard {...props} />}
      <TitleRow>
        <S.Title id={id}>Curriculum</S.Title>
        {props.editContent}
      </TitleRow>
      <Curriculum modules={props.modules} labelledBy={id} problem={props.problem} />
      {alone ? <Objectives objectives={objectives} /> : null}
    </S.Outline>
  );
}
