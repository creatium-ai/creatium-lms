import { AlertIcon, EmptyState, PageHeader } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { ActionLink, Card, PageStack } from '../../../_ui/parts';
import { MISSING_COPY } from '../_copy/courses';
import { COURSES_PATH } from '../_list/list-state';

/** Said by the page for a course that is not there, whoever asks. */
export function MissingCourse({
  back = COURSES_PATH,
  title = MISSING_COPY.title,
}: {
  back?: string;
  title?: string;
}): JSX.Element {
  return (
    <PageStack>
      <PageHeader title={title} />
      <Card>
        <EmptyState
          icon={<AlertIcon />}
          title={MISSING_COPY.body}
          action={<ActionLink href={back}>{MISSING_COPY.back}</ActionLink>}
        />
      </Card>
    </PageStack>
  );
}
