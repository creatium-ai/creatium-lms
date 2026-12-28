'use client';

import type { MadePicture, PictureBody } from '@open-lms/contracts';
import { Breadcrumbs, Button, Notice, PageHeader } from '@open-lms/maker-ui';
import type { FormEvent, JSX, ReactNode } from 'react';
import { BroughtIntoView } from '../../../_ui/BroughtIntoView';
import { ActionLink, Fact, ShellLink } from '../../../_ui/parts';
import { CONFLICTS, failureText } from '../_copy/reasons';
import type { SaveResult } from '../_actions/change';
import { StorageText } from '../_deleted/StorageText';
import { coursePath } from '../_course/model';
import { CoverPicker } from '../_cover/CoverPicker';
import { useMaking, type Making } from '../_cover/useMaking';
import { useReading, type Reading } from '../_cover/useReading';
import { LeaveUnsaved } from '../_leave/LeaveQuestion';
import { COURSES_PATH } from '../_list/list-state';
import { ChangedMeanwhile } from './ChangedMeanwhile';
import type { FormValues } from './course-form';
import { CourseFields } from './CourseFields';
import type { SeenForm } from './seen-form';
import * as S from './styles';
import type { TheirChanges } from './their-changes';
import { SUBMIT_ID, useCourseForm, type Problem as FormProblem } from './useCourseForm';
import { useSavedCover } from './useSavedCover';
import { useSeenForm } from './useSeenForm';

export interface CourseFormProps extends SeenForm {
  categories?: readonly string[];
  /** Whether a picture can be made for it. Null or left out: not known, so it is not offered. */
  madePicture?: MadePicture | null;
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
  making: Making | null;
  form: Pick<CourseFormState, 'values' | 'busy' | 'set'>;
}

function SavedCover({ title, cover, reading, making, form }: SavedCoverProps): JSX.Element {
  return (
    <CoverPicker
      wide
      title={title}
      photo={cover.photoOf(form.values)}
      own={cover.own}
      disabled={form.busy}
      onPhoto={(coverPhoto) => form.set({ coverPhoto })}
      reading={reading}
      making={making}
    />
  );
}

interface WhyNotProps {
  problem: FormProblem;
  theirs: TheirChanges | null;
}

const WhyNot = ({ problem, theirs }: WhyNotProps): JSX.Element =>
  problem.kind === 'changed_meanwhile' ? (
    <ChangedMeanwhile theirs={theirs} />
  ) : (
    <StorageText>{failureText(problem, CONFLICTS.change)}</StorageText>
  );

/** The form, its picture, and a file on its way to being that picture. */
function useFormWithCover(opened: CourseFormProps) {
  const { seen, theirs, asked, hear } = useSeenForm(opened);
  const { rules, initial } = seen;
  const cover = useSavedCover(seen, asked);
  const save = async (values: FormValues): Promise<SaveResult> => {
    const result = await cover.save(values);
    form.set(hear(values, result, cover) ?? {});
    return result;
  };
  const hasMore = cover.hasUpload;
  const form: CourseFormState = useCourseForm({ initial, rules, hasMore, save });
  const preview = (picture: PictureBody) => {
    cover.setUpload(picture);
    form.set({ coverPhoto: '' });
  };
  const making = useMaking(
    seen.course.id,
    opened.madePicture ?? null,
    (version) => {
      cover.showMade(version);
      form.set({ coverPhoto: '' });
    },
    preview,
    seen.course.coverVersion,
  );
  const reading = useReading((picture) => {
    preview(picture);
    making?.drop();
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    // Until then the course would be saved without the picture.
    if (!reading.isReading && !making?.waitsForPreview) {
      void form.submit();
    }
  };
  return { ...seen, theirs, cover, form, reading, making, submit };
}

type SaveActionsProps = Pick<SavedCoverProps, 'form' | 'reading' | 'making'> & { courseId: string };

function SaveActions({ courseId, form, reading, making }: SaveActionsProps): JSX.Element {
  return (
    <>
      {making?.waitsForPreview ? (
        <Notice tone="info">
          Stay on this page until the picture is ready, then save your changes.
        </Notice>
      ) : null}
      <S.Buttons>
        <ActionLink href={coursePath(courseId)}>Cancel</ActionLink>
        <Button
          id={SUBMIT_ID}
          type="submit"
          size="lg"
          loading={form.busy || reading.isReading}
          disabled={making?.waitsForPreview}
        >
          Save changes
        </Button>
      </S.Buttons>
    </>
  );
}

/** The form that changes a course. */
export function CourseForm(props: CourseFormProps): JSX.Element {
  const { categories, silentTools } = props;
  const { course, rules, theirs, cover, form, reading, making, submit } = useFormWithCover(props);
  const waiting = reading.isReading || making?.waitsForPreview;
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
          <SavedCover title={course.title} {...{ cover, reading, making, form }} />
          <Problem
            answer={form.problem}
            text={form.problem && <WhyNot problem={form.problem} theirs={theirs} />}
          />
          <SaveActions courseId={course.id} {...{ form, reading, making }} />
        </S.Form>
      </S.FormCard>
      {form.isUnsaved || waiting ? <LeaveUnsaved isSaving={form.busy} leave={form.leave} /> : null}
    </S.Page>
  );
}
