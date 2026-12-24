'use client';

import type { JSX, ReactNode } from 'react';
import type { ShownKind } from '../../../../_api/course-shape';
import { kindLabel } from '../_copy/courses';
import type { Pictured } from '../_cover/picture';
import { useCoursePicture } from '../_cover/useCoursePicture';
import type { CurriculumModule } from './course-modules';
import * as S from './details-styles';
import { Objectives } from './Objectives';

const COPY = { label: 'Course details', none: 'No description.' } as const;

export interface DetailsCardProps {
  title: string;
  /** The page's own heading on the course's page; under the step's heading in the wizard. */
  heading: 'h1' | 'h2';
  description: string | null;
  /** What people learn in it, a line each. */
  objectives?: readonly string[];
  category: string | null;
  /** The picture chosen for it. Nothing in it: one of the default pictures, by its name. */
  cover: Omit<Pictured, 'title'>;
  /** Where the course stands: "Draft", "Published". */
  status: string;
  modules: readonly CurriculumModule[];
  /** How many it has, where that is all that is known of them. */
  counts?: { modules: number; items: number };
  /** The way to change these details, for someone who can. */
  edit?: ReactNode;
}

const kindsIn = (modules: readonly CurriculumModule[]): ShownKind[] => [
  ...new Set(modules.flatMap(({ items }) => items.map(({ kind }) => kind))),
];

/** "Video, roleplay, coach": each kind once, in the order the course has them. */
function includes(kinds: readonly ShownKind[]): string {
  const [first, ...rest] = kinds.map((kind) => kindLabel(kind));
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
  const items = modules.reduce((sum, module) => sum + module.items.length, 0);
  const all = [
    ['Modules', divided ? String(counts?.modules ?? modules.length) : ''],
    ['Lessons', String(counts?.items ?? items)],
    ['Includes', includes(kindsIn(modules))],
    ['Status', status],
  ] as const;
  return all.filter(([, value]) => value !== '');
}

/** The course's picture, its name, what it is about and the facts about it. */
export function DetailsCard(props: DetailsCardProps): JSX.Element {
  const { title, heading, description, objectives = [], category, cover, edit } = props;
  const picture = useCoursePicture({ ...cover, title });
  return (
    <S.Details role="group" aria-label={COPY.label}>
      <S.Cover src={picture} alt="" />
      <S.About>
        <div>
          <S.Name as={heading}>{title}</S.Name>
          <S.Text>{description?.trim() || COPY.none}</S.Text>
        </div>
        <Objectives inCard objectives={objectives} />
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
