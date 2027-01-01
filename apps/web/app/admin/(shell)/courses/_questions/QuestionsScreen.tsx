'use client';

import { Breadcrumbs, Button, PageHeader } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { PageStack, ShellLink } from '../../../_ui/parts';
import { LIBRARY_PATH } from '../_library/library-state';
import { Said } from '../_library/Said';
import { QUESTIONS_COPY as C } from './copy';
import type { QuestionsView } from './load';
import { QuestionDialog } from './QuestionDialog';
import { QuestionList } from './QuestionList';
import { useQuestionChanges } from './useQuestionChanges';

const TRAIL = [{ label: C.library, href: LIBRARY_PATH }, { label: C.title }];

export interface QuestionsScreenProps {
  view: QuestionsView;
  refusedSearch?: boolean;
}

/** The question bank: its heading and the way to add to it, then the questions. */
export function QuestionsScreen(props: QuestionsScreenProps): JSX.Element {
  const { view, refusedSearch = false } = props;
  const { opened, open, close, said, saving, ask, saved } = useQuestionChanges(view);
  return (
    <PageStack>
      <PageHeader
        breadcrumbs={<Breadcrumbs items={TRAIL} linkComponent={ShellLink} />}
        title={C.title}
        description={C.intro}
        actions={
          <Button aria-haspopup="dialog" onClick={() => open({ kind: 'new', question: null })}>
            {C.add}
          </Button>
        }
      />
      {said === null ? null : <Said said={said} />}
      <QuestionList {...{ view, refusedSearch, saving }} onAsk={ask} />
      {opened === null ? null : (
        <QuestionDialog
          key={`${opened.kind} ${opened.question?.id ?? ''}`}
          opened={opened}
          categories={view.categories}
          onSaved={saved}
          close={close}
        />
      )}
    </PageStack>
  );
}
