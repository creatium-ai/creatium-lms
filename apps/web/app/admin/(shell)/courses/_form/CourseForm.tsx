'use client';

import type { MadePicture } from '@open-lms/contracts';
import { Breadcrumbs, Button, Notice, PageHeader } from '@open-lms/maker-ui';
import type { FormEvent, JSX } from 'react';
import { ActionLink, Fact, ShellLink } from '../../../_ui/parts';
import { CONFLICTS, failureText } from '../_copy/reasons';
import { coursePath } from '../_course/model';
import { CoverPicker } from '../_cover/CoverPicker';
import { useMaking, type Making } from '../_cover/useMaking';
import { useReading, type Reading } from '../_cover/useReading';
import { LeaveUnsaved } from '../_leave/LeaveQuestion';
import { COURSES_PATH } from '../_list/list-state';
import type { FormRules, FormValues } from './course-form';
import { CourseFields } from './CourseFields';
import * as S from './styles';
import { SUBMIT_ID, useCourseForm } from './useCourseForm';
import { useSavedCover, type SavedCourse } from './useSavedCover';

export interface CourseFormProps {
  course: SavedCourse;
  rules: FormRules;
  initial: FormValues;
  categories?: readonly string[];
  /** Whether a picture can be made for it. Null or left out: not known, so it is not offered. */
  madePicture?: MadePicture | null;
}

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

// Always in the page, so a screen reader hears the text when it arrives.
export function Problem({ text }: { text: string | null }): JSX.Element {
  return <div role="alert">{text ? <Notice tone="warning">{text}</Notice> : null}</div>;
}

interface SavedCoverProps {
  /** The name it has now: the default picture stays with it while another is typed. */
  title: string;
  cover: ReturnType<typeof useSavedCover>;
  reading: Reading;
  making: Making | null;
  form: Pick<ReturnType<typeof useCourseForm>, 'values' | 'busy' | 'set'>;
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

/** The form, its picture, and a file on its way to being that picture. */
function useFormWithCover({ course, rules, initial, madePicture = null }: CourseFormProps) {
  const cover = useSavedCover(course, rules, initial);
  const { save, hasUpload } = cover;
  const form = useCourseForm({ initial, rules, hasMore: hasUpload, save });
  const making = useMaking(
    course.id,
    madePicture,
    (version) => {
      cover.showMade(version);
      form.set({ coverPhoto: '' });
    },
    (picture) => {
      cover.setUpload(picture);
      form.set({ coverPhoto: '' });
    },
  );
  const reading = useReading((picture) => {
    cover.setUpload(picture);
    form.set({ coverPhoto: '' });
    making?.drop();
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    // Until then the course would be saved without the picture.
    if (!reading.isReading) {
      void form.submit();
    }
  };
  return { cover, form, reading, making, submit };
}

/** The form that changes a course. */
export function CourseForm(props: CourseFormProps): JSX.Element {
  const { course, rules, categories } = props;
  const { cover, form, reading, making, submit } = useFormWithCover(props);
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
            rules={rules}
          />
          <SavedCover title={course.title} {...{ cover, reading, making, form }} />
          <Problem text={form.problem ? failureText(form.problem, CONFLICTS.change) : null} />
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
