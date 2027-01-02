'use client';

import type { JSX, ReactNode } from 'react';
import type { Course } from '../../../../_api/course-shape';
import { itemLabel } from '../_copy/courses';
import type { Pictured } from '../_cover/picture';
import { useCoursePicture } from '../_cover/useCoursePicture';
import type { CurriculumModule } from './course-modules';
import * as S from './details-styles';
import { Objectives } from './Objectives';

export const DETAILS_COPY = { label: 'Course details', none: 'No description.' } as const;

export interface DetailsCardProps {
  title: string;
  description: string | null;
  /** What people learn in it, a line each. */
  objectives?: readonly string[];
  category: string | null;
  /** The picture chosen for it. Nothing in it: one of the default pictures, by its name. */
  cover: Omit<Pictured, 'title'>;
  /** Where the course stands: "Draft", "Published", or null when already shown above the card. */
  status: string | null;
  modules: readonly CurriculumModule[];
  /** How many it has, where that is all that is known of them. */
  counts?: Course['moduleCounts'];
  /** The way to change these details, for someone who can. */
  edit?: ReactNode;
}

const labelsIn = (modules: readonly CurriculumModule[]): string[] => [
  ...new Set(modules.flatMap(({ items }) => items.map(itemLabel))),
];

/** "Video, roleplay, coach": each kind once, in the order the course has them. */
function includes([first, ...rest]: readonly string[]): string {
  return [first, ...rest.map((label) => (label.startsWith('SCORM') ? label : label.toLowerCase()))]
    .filter(Boolean)
    .join(', ');
}

/** The facts under the description. Modules only when the course is divided. */
export function factsOf({
  modules,
  counts,
  status,
}: Pick<DetailsCardProps, 'modules' | 'counts' | 'status'>): (readonly [string, string])[] {
  const divided = counts !== undefined || modules.some(({ title }) => title !== null);
  const items = modules.flatMap((module) => module.items);
  const optional = counts ? (counts.optional ?? 0) : items.filter((item) => item.optional).length;
  const total = counts ? counts.items + optional : items.length;
  const lessons = optional > 0 ? `${total}, ${optional} optional` : String(total);
  const all = [
    ['Modules', divided ? String(counts?.modules ?? modules.length) : ''],
    ['Lessons', lessons],
    ['Includes', includes(labelsIn(modules))],
    ['Status', status ?? ''],
  ] as const;
  return all.filter(([, value]) => value !== '');
}

/** The course's picture, its name, what it is about and the facts about it. */
export function DetailsCard(props: DetailsCardProps): JSX.Element {
  const { title, description, objectives = [], category, cover, edit } = props;
  const picture = useCoursePicture({ ...cover, title });
  return (
    <S.Details role="group" aria-label={DETAILS_COPY.label}>
      <S.Cover src={picture} alt="" />
      <S.About>
        <div>
          <S.Name>{title}</S.Name>
          <S.Text>{description?.trim() || DETAILS_COPY.none}</S.Text>
        </div>
        <Objectives objectives={objectives} />
        {category === null ? null : <S.Category>{category}</S.Category>}
        <S.Rows>
          {factsOf(props).map(([term, value]) => (
            <div key={term}>
              <dt>{term}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </S.Rows>
        {edit ? <S.Edit>{edit}</S.Edit> : null}
      </S.About>
    </S.Details>
  );
}
