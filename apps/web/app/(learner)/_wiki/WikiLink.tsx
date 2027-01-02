'use client';

import { useId, type JSX } from 'react';
import { ActionLink } from '../../admin/_ui/parts';
import { LocalDate } from '../_courses/LocalDate';
import { Head, Root } from '../_grades/CourseGrades';
import { WIKI_TITLE, wikiPath } from '../_ui/routes';

interface WikiLinkProps {
  courseId: string;
  editedAt: string;
}

/** Under a course: that its authors keep a page for it, and how fresh that is. */
export function WikiLink({ courseId, editedAt }: WikiLinkProps): JSX.Element {
  const id = useId();
  return (
    <Root aria-labelledby={id}>
      <Head>
        <h2 id={id}>{WIKI_TITLE}</h2>
        <ActionLink href={wikiPath(courseId)} aria-label={`Read the ${WIKI_TITLE.toLowerCase()}`}>
          Read
        </ActionLink>
      </Head>
      <p>
        Updated <LocalDate iso={editedAt} short />
      </p>
    </Root>
  );
}
