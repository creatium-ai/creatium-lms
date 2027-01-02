import { SectionCard } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { Course } from '../../../../_api/course-shape';
import { PageStack } from '../../../_ui/parts';
import { EntriesSection } from '../_entries/EntriesSection';
import type { EntriesView } from '../_entries/load';
import { HandInsSection } from '../_hand-ins/HandInsSection';
import type { HandInsView } from '../_hand-ins/load';
import { LEARNERS_COPY } from '../_learners/learners-copy';
import { LearnersSection } from '../_learners/LearnersSection';
import type { LearnersView } from '../_learners/load';
import type { Abilities } from './abilities';
import type { Mark } from './MarkNotice';
import { coursePath } from './model';
import * as S from './styles';

interface PeopleProps {
  course: Course;
  learners: LearnersView | null;
  entries?: EntriesView;
  handIns?: HandInsView;
  abilities: Abilities;
  mark: Mark;
}

/** Who is enrolled, or who can say so. Enrolling is up on the picture once the course is published. */
export function People(props: PeopleProps): JSX.Element {
  const { course, learners, entries, handIns, abilities, mark } = props;
  const added = (
    <>
      {handIns ? <HandInsSection courseId={course.id} view={handIns} /> : null}
      {entries ? <EntriesSection courseId={course.id} view={entries} /> : null}
    </>
  );
  return learners === null || learners.kind === 'missing' ? (
    <PageStack>
      {added}
      <SectionCard title={LEARNERS_COPY.title}>
        <S.Standing>{LEARNERS_COPY.hidden}</S.Standing>
      </SectionCard>
    </PageStack>
  ) : (
    <LearnersSection
      course={{ id: course.id, title: course.title }}
      view={learners}
      base={coursePath(course.id)}
      abilities={course.published ? { ...abilities, enrol: false } : abilities}
      enrolNow={mark === 'enrol'}
      withGroups
    >
      {added}
    </LearnersSection>
  );
}
