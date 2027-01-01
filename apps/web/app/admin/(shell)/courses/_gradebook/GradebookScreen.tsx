'use client';

import { Breadcrumbs, Button, ChartIcon, EmptyState, Notice, PageHeader } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import type { JSX } from 'react';
import { Card, Fact, PageStack, ShellLink } from '../../../_ui/parts';
import { useFileExport } from '../../../_ui/useFileExport';
import { THIS_COURSE } from '../_copy/courses';
import { MissingCourse } from '../_course/CourseScreen';
import { fileNameOf } from '../_learners/learner-filter';
import { reportPath } from '../_list/areas';
import { PROGRESS_PATH } from '../_list/list-state';
import { gradebookPath, importPath } from './address';
import { EXPORT_PROBLEMS, GRADEBOOK_COPY as C } from './copy';
import { GradebookList } from './GradebookList';
import type { GradebookView } from './load';

export interface GradebookScreenProps {
  /** Null for an address that is not a course's. */
  courseId: string | null;
  view: GradebookView;
  refusedSearch: boolean;
  /** False for a manager of some teams, whom the API gives only their own people. */
  everyone: boolean;
  /** False for someone who only audits. */
  mayCorrect: boolean;
}

type Book = Extract<GradebookView, { kind: 'book' }>;
type BookProps = Omit<GradebookScreenProps, 'view' | 'courseId'> & { book: Book; courseId: string };

function trailOf(courseId: string, title: string | null) {
  const course = { id: courseId, title: title ?? THIS_COURSE };
  return [
    { label: 'Analytics', href: PROGRESS_PATH },
    { label: course.title, href: reportPath(course) },
    { label: C.title },
  ];
}

const NoLessons = (): JSX.Element => (
  <Card>
    <EmptyState icon={<ChartIcon />} title={C.noLessons} body={C.noLessonsBody} />
  </Card>
);

/** What stands under the title: why there is nothing to list, or the people. */
function Listed({
  courseId,
  book,
  refusedSearch,
}: Omit<BookProps, 'everyone' | 'mayCorrect'>): JSX.Element {
  const isRead = book.list.kind === 'rows';
  if (isRead && book.lessons.length === 0) {
    return <NoLessons />;
  }
  return (
    <>
      {isRead && !book.enabled ? <Notice tone="info">{C.off}</Notice> : null}
      <GradebookList {...{ courseId, book, refusedSearch }} />
    </>
  );
}

interface ActionsProps {
  file: ReturnType<typeof useFileExport>;
  /** Left out for someone who may not correct a score. */
  onImport?: () => void;
}

const hasFile = ({ list, lessons }: Book): boolean =>
  list.kind === 'rows' && list.rows.length > 0 && lessons.length > 0;

/** The way to a file of scores, and the gradebook as one. */
function Actions({ file, onImport }: ActionsProps): JSX.Element {
  return (
    <>
      {onImport ? (
        <Button variant="secondary" onClick={onImport}>
          {C.import}
        </Button>
      ) : null}
      <Button variant="secondary" onClick={file.run} loading={file.busy} busyLabel={C.busy}>
        {C.export}
      </Button>
    </>
  );
}

function OneBook({ courseId, book, refusedSearch, ...may }: BookProps): JSX.Element {
  const router = useRouter();
  const { title } = book;
  const name = fileNameOf(`${C.title}, ${title ?? THIS_COURSE}`);
  const file = useFileExport(`${gradebookPath(courseId)}/export`, name);
  return (
    <PageStack>
      <PageHeader
        title={C.title}
        description={may.everyone ? C.intro : <Fact>{C.teams}</Fact>}
        breadcrumbs={<Breadcrumbs items={trailOf(courseId, title)} linkComponent={ShellLink} />}
        actions={
          hasFile(book) ? (
            <Actions
              file={file}
              onImport={may.mayCorrect ? () => router.push(importPath(courseId)) : undefined}
            />
          ) : null
        }
      />
      {file.problem ? (
        <Notice tone="warning" role="alert">
          {EXPORT_PROBLEMS[file.problem]}
        </Notice>
      ) : null}
      <Listed {...{ courseId, book, refusedSearch }} />
    </PageStack>
  );
}

/** Everyone in a course that the viewer may see, with their scores and course grade. */
export function GradebookScreen({ courseId, view, ...rest }: GradebookScreenProps): JSX.Element {
  return courseId === null || view.kind === 'missing' ? (
    <MissingCourse back={PROGRESS_PATH} />
  ) : (
    <OneBook courseId={courseId} book={view} {...rest} />
  );
}
