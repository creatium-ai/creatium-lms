'use client';

import { Breadcrumbs, Button, PageHeader } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { ActionLink, ShellLink } from '../../../_ui/parts';
import { failureText } from '../_copy/reasons';
import { ChangedMeanwhile } from '../_form/ChangedMeanwhile';
import { EMPTY_FORM } from '../_form/course-form';
import { DetailFields } from '../_form/CourseFields';
import { Problem } from '../_form/CourseForm';
import * as S from '../_form/styles';
import type { TheirChanges } from '../_form/their-changes';
import { SUBMIT_ID, useCourseForm, type Problem as FormProblem } from '../_form/useCourseForm';
import { LeaveUnsaved } from '../_leave/LeaveQuestion';
import { LIBRARY_PATH } from '../_library/library-state';
import { PackagesOff } from '../_package/PackagesOff';
import { useTakesPackages } from '../_package/PackagesStatus';
import { packagePath } from '../_package/paths';
import { videoPath } from '../_upload/paths';
import { NEW_FILE_COPY, type FileKind } from './copy';
import { useSaveOnce } from './useSaveOnce';

const UPLOAD_AT = { package: packagePath, video: videoPath };

interface NewFileScreenProps {
  kind: FileKind;
  categories?: readonly string[];
}

const Top = ({ title, lead }: { title: string; lead?: string }): JSX.Element => (
  <PageHeader
    title={title}
    description={lead}
    breadcrumbs={
      <Breadcrumbs
        items={[{ label: NEW_FILE_COPY.library, href: LIBRARY_PATH }, { label: title }]}
        linkComponent={ShellLink}
      />
    }
  />
);

interface WhyNotProps {
  problem: FormProblem | null;
  theirs: TheirChanges | null;
  refused: string;
}

function WhyNot({ problem, theirs, refused }: WhyNotProps): JSX.Element {
  if (problem?.kind === 'changed_meanwhile') {
    return <Problem text={<ChangedMeanwhile theirs={theirs} isNew />} />;
  }
  return <Problem text={problem ? failureText(problem, refused) : null} />;
}

function NewFileForm({ kind, categories }: NewFileScreenProps): JSX.Element {
  const C = { ...NEW_FILE_COPY, ...NEW_FILE_COPY[kind] };
  const { save, theirs, taken } = useSaveOnce();
  const { values, errors, set, busy, problem, ...form } = useCourseForm({
    initial: EMPTY_FORM,
    rules: { contentFixed: true },
    next: UPLOAD_AT[kind],
    save,
    taken,
  });
  return (
    <S.Page>
      <Top title={C.title} lead={C.lead} />
      <S.FormCard>
        <S.Form
          noValidate
          aria-label={C.title}
          onSubmit={(event) => {
            event.preventDefault();
            void form.submit();
          }}
        >
          <DetailFields {...{ values, errors, set, categories }} disabled={busy} />
          <WhyNot {...{ problem, theirs }} refused={C.refused} />
          <S.Buttons>
            <ActionLink href={LIBRARY_PATH}>{C.cancel}</ActionLink>
            <Button id={SUBMIT_ID} type="submit" size="lg" loading={busy}>
              {C.next}
            </Button>
          </S.Buttons>
        </S.Form>
        {form.isUnsaved ? <LeaveUnsaved isSaving={busy} leave={form.leave} /> : null}
      </S.FormCard>
    </S.Page>
  );
}

/**
 * Names what an uploaded file becomes, then goes on to the page that uploads it. Where that page
 * would refuse the file it says so here, before there is an empty course.
 */
export function NewFileScreen(props: NewFileScreenProps): JSX.Element {
  const takesPackages = useTakesPackages();
  if (props.kind !== 'package' || takesPackages) {
    return <NewFileForm {...props} />;
  }
  return (
    <S.Page>
      <Top title={NEW_FILE_COPY.package.title} />
      <PackagesOff href={LIBRARY_PATH} label={NEW_FILE_COPY.back} />
    </S.Page>
  );
}
