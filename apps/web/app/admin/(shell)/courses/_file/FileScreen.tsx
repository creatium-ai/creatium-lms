'use client';

import { Breadcrumbs, PageHeader } from '@open-lms/maker-ui';
import { useState, type ComponentType, type JSX } from 'react';
import { ShellLink, VisuallyHidden } from '../../../_ui/parts';
import { NEW_COURSE } from '../_copy/courses';
import { Page } from '../_form/styles';
import { LeaveQuestion } from '../_leave/LeaveQuestion';
import { ADD_PATH, COURSES_PATH } from '../_list/list-state';
import { Choosing, Refused, saidOf } from '../_package/Choosing';
import { PACKAGE_COPY } from '../_package/package-copy';
import { useUpload } from '../_package/useUpload';
import { Working } from '../_package/Working';
import { useScreenOn } from '../_upload/browser';
import { fileKeys } from './keys';
import { runFile, type FileDone, type FileWay } from './run';

const TRAIL = [
  { label: 'Courses', href: COURSES_PATH },
  { label: NEW_COURSE, href: ADD_PATH },
];

interface Words {
  title: string;
  lead: string;
  label: string;
  hint: string;
  /** What the drop area asks for. Left out, a zip. */
  drop?: string;
  /** For a file of another kind. */
  notZip: (fileName: string) => string;
  checking: { title: string; body: string };
  leaving: Record<'sending' | 'checking', { title: string; message: string }>;
  /** The names and types a browser offers to choose. Left out, those of a zip. */
  accept?: string;
}

interface FileScreenProps<Answer> {
  words: Words;
  way: FileWay<Answer>;
  /** What is shown once the course is there. */
  Made: ComponentType<Answer>;
}

/** Makes a draft from one file, whichever kind it is. */
export function FileScreen<Answer extends object>(props: FileScreenProps<Answer>): JSX.Element {
  const { words, way, Made } = props;
  const [keys] = useState(fileKeys);
  const { stage, refused, said, choose, forget, retry, cancel } = useUpload<FileDone<Answer>>(
    (run) => runFile({ ...run, ...way, keys }),
  );
  const during = stage.kind === 'sending' || stage.kind === 'checking' ? stage.kind : null;
  useScreenOn(during !== null);
  return (
    <Page>
      <PageHeader
        title={words.title}
        description={stage.kind === 'done' ? undefined : words.lead}
        breadcrumbs={
          <Breadcrumbs items={[...TRAIL, { label: words.title }]} linkComponent={ShellLink} />
        }
      />
      {refused ? <Refused {...refused} /> : null}
      {stage.kind === 'choosing' ? (
        <Choosing {...words} onChoose={choose} onWrong={forget} takeFocus={said !== ''} />
      ) : null}
      {stage.kind === 'done' ? <Made {...stage.made} /> : null}
      {stage.kind === 'choosing' || stage.kind === 'done' ? null : (
        <Working stage={stage} onRetry={retry} onCancel={cancel} checking={words.checking} />
      )}
      <VisuallyHidden role="status">{saidOf(stage, said, words.checking.title)}</VisuallyHidden>
      {during ? (
        <LeaveQuestion
          {...words.leaving[during]}
          confirmLabel={PACKAGE_COPY.leave}
          cancelLabel={PACKAGE_COPY.stay}
        />
      ) : null}
    </Page>
  );
}
