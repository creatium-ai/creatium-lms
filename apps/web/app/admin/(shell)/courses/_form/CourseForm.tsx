'use client';

import { Breadcrumbs, Button, Notice, PageHeader } from '@open-lms/maker-ui';
import type { FormEvent, JSX, ReactNode } from 'react';
import { BroughtIntoView } from '../../../_ui/BroughtIntoView';
import { ActionLink, Fact, ShellLink } from '../../../_ui/parts';
import { CONFLICTS, failureText } from '../_copy/reasons';
import type { SaveResult } from '../_actions/change';
import { StorageText } from '../_deleted/StorageText';
import { coursePath } from '../_course/model';
import { CoverPicker } from '../_cover/CoverPicker';
import { useReading, type Reading } from '../_cover/useReading';
import { LeaveUnsaved } from '../_leave/LeaveQuestion';
import { COURSES_PATH } from '../_list/list-state';
import { ChangedMeanwhile } from './ChangedMeanwhile';
import type { FormValues } from './course-form';
import { CourseFields } from './CourseFields';
import { MEANWHILE_COPY as C } from './form-copy';
import type { SeenForm } from './seen-form';
import * as S from './styles';
import type { TheirChanges } from './their-changes';
import { SUBMIT_ID, useCourseForm, type Problem as FormProblem } from './useCourseForm';
import { useSavedCover } from './useSavedCover';
import { useSeenForm } from './useSeenForm';

export interface CourseFormProps extends SeenForm {
  categories?: readonly string[];
  /** Tools in its lessons that never sent a result, by name. */
  silentTools?: readonly string[];
}

type CourseFormState = ReturnType<typeof useCourseForm>;

function FormHeader({ course }: Pick<CourseFormProps, 'course'>): JSX.Element {
  const trail = [
    { label: 'Courses', href: COURSES_PATH },
    { label: course.title, href: coursePath(course.id) },
    { label: 'Change' },
  ];
  return (
    <PageHeader
      title={`Change ${course.title}`}
      description={
        <Fact>Changes reach learners the next time they open the course. Progress is kept.</Fact>
      }
      breadcrumbs={<Breadcrumbs items={trail} linkComponent={ShellLink} />}
    />
  );
}

interface ProblemProps {
  text: ReactNode;
  /** What was answered: each new one is brought into view. */
  answer?: object | null;
}

// Always in the page, so a screen reader hears the text when it arrives.
export function Problem({ text, answer }: ProblemProps): JSX.Element {
  const words = typeof text === 'string' && text ? <StorageText>{text}</StorageText> : text;
  const notice = words ? <Notice tone="warning">{words}</Notice> : null;
  return (
    <div role="alert">
      {answer ? <BroughtIntoView message={answer}>{notice}</BroughtIntoView> : notice}
    </div>
  );
}

interface SavedCoverProps {
  /** The name it has now: the default picture stays with it while another is typed. */
  title: string;
  cover: ReturnType<typeof useSavedCover>;
  reading: Reading;
  theirs: TheirChanges | null;
  form: Pick<CourseFormState, 'values' | 'busy' | 'set'>;
}

function SavedCover({ title, cover, reading, theirs, form }: SavedCoverProps): JSX.Element {
  const isTheirsNew = theirs?.clashes.some(({ label }) => label === C.picture) === true;
  const keep = () => {
    reading.drop();
    cover.keepSaved();
    form.set({ coverPhoto: '' });
  };
  return (
    <>
      <CoverPicker
        wide
        title={title}
        photo={cover.photoOf(form.values)}
        own={cover.own}
        disabled={form.busy}
        onPhoto={(coverPhoto) => form.set({ coverPhoto })}
        reading={reading}
      />
      {isTheirsNew && cover.hasUpload && cover.saved ? (
        <Button
          type="button"
          variant="secondary"
          size="lg"
          disabled={form.busy}
          onClick={keep}
          startIcon={
            <img src={cover.saved} width={56} height={32} alt="" style={{ objectFit: 'cover' }} />
          }
        >
          {C.keep}
        </Button>
      ) : null}
    </>
  );
}

interface WhyNotProps {
  problem: FormProblem;
  theirs: TheirChanges | null;
}

const WhyNot = ({ problem, theirs }: WhyNotProps): JSX.Element =>
  problem.kind === 'changed_meanwhile' ? (
    <ChangedMeanwhile theirs={theirs} lead={problem.detailsSaved ? C.detailsSaved : undefined} />
  ) : (
    <StorageText>{failureText(problem, CONFLICTS.change)}</StorageText>
  );

/** The form, its picture, and a file on its way to being that picture. */
function useFormWithCover(opened: SeenForm) {
  const { seen, theirs, asked, hear } = useSeenForm(opened);
  const { rules, initial } = seen;
  const cover = useSavedCover(seen, asked);
  const save = async (values: FormValues): Promise<SaveResult> => {
    const result = await cover.save(values);
    form.set(hear(values, result, cover) ?? {});
    return result;
  };
  const form: CourseFormState = useCourseForm({
    initial,
    rules,
    hasMore: cover.hasUpload,
    save,
  });
  const reading = useReading((picture) => {
    cover.setUpload(picture);
    form.set({ coverPhoto: '' });
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    // Until then the course would be saved without the picture.
    if (!reading.isReading) {
      void form.submit();
    }
  };
  return { ...seen, theirs, cover, form, reading, submit };
}

/** The form that changes a course. */
export function CourseForm(props: CourseFormProps): JSX.Element {
  const { categories, silentTools } = props;
  const { course, rules, theirs, cover, form, reading, submit } = useFormWithCover(props);
  const { isReading } = reading;
  return (
    <S.Page>
      <FormHeader course={course} />
      <S.FormCard>
        <S.Form noValidate aria-label={`Change ${course.title}`} onSubmit={submit}>
          <CourseFields
            values={form.values}
            errors={form.errors}
            set={form.set}
            disabled={form.busy}
            categories={categories}
            silentTools={silentTools}
            rules={rules}
          />
          <SavedCover title={course.title} {...{ cover, reading, theirs, form }} />
          <Problem
            answer={form.problem}
            text={form.problem && <WhyNot problem={form.problem} theirs={theirs} />}
          />
          <S.Buttons>
            <ActionLink href={coursePath(course.id)}>Cancel</ActionLink>
            <Button id={SUBMIT_ID} type="submit" size="lg" loading={form.busy || isReading}>
              Save changes
            </Button>
          </S.Buttons>
        </S.Form>
      </S.FormCard>
      {form.isUnsaved || isReading ? (
        <LeaveUnsaved isSaving={form.busy} leave={form.leave} />
      ) : null}
    </S.Page>
  );
}
