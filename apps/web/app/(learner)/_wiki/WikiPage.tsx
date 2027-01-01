'use client';

import type { MyCourseWiki } from '@open-lms/contracts';
import type { JSX } from 'react';
import { pageLms } from '../../_lms/page-lms';
import { forLms } from '../../_lms/page-param';
import { PageBody } from '../../_page/PageBody';
import { Book } from '../_course/Book';
import { BackLink } from '../_course/CourseParts';
import { Title, TitleRow } from '../_course/CourseView.styles';
import { Sheet } from '../_course/PagePlayer.styles';
import { LocalDate } from '../_courses/LocalDate';
import { coursePath, WIKI_TITLE } from '../_ui/routes';

interface WikiPageProps {
  course: { id: string; title: string };
  page: NonNullable<MyCourseWiki['page']>;
}

/** The page that the authors of a course write together, to read. */
export function WikiPage({ course, page: { doc, editedAt } }: WikiPageProps): JSX.Element {
  // A picture sends no header of ours, so its address names the LMS.
  const pictureAt = (id: string): string =>
    forLms(`/learner-api/me/courses/${course.id}/wiki/pictures/${id}`, pageLms());
  return (
    <>
      <BackLink title={course.title} href={coursePath(course.id)} />
      <TitleRow>
        <Title>
          <h1>{WIKI_TITLE}</h1>
          <p>
            Updated <LocalDate iso={editedAt} short />
          </p>
        </Title>
      </TitleRow>
      <Sheet>
        {doc.book ? (
          <Book doc={doc} pictureAt={pictureAt}>
            {null}
          </Book>
        ) : (
          <PageBody doc={doc} pictureAt={pictureAt} />
        )}
      </Sheet>
    </>
  );
}
