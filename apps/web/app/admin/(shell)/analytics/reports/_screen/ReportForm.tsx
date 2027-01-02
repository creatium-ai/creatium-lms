import { LearnerStatus, REPORT_FIELDS, SAVED_REPORT_LIMITS } from '@open-lms/contracts';
import {
  Button,
  Checkbox,
  RemoteSearchSelect,
  SectionCard,
  Select,
  Switch,
  TextField,
} from '@open-lms/maker-ui';
import { useId, type FormEvent, type JSX } from 'react';
import { AmongFilter } from '../../../courses/_learners/AmongFilter';
import { STATUS_WORDS } from '../../../courses/_learners/learners-copy';
import { Form } from '../../../settings/sign-in/_screen/styles';
import { columnText, FORM } from '../_copy';
import { withField } from '../_state/draft';
import * as S from './styles';
import { EVERY_COURSE, useCourseChoices } from './useCourseChoices';
import type { ReportFormState } from './useReportForm';

const STATUSES = LearnerStatus.options.map((value) => ({ value, label: STATUS_WORDS[value] }));

interface PartProps {
  form: ReportFormState;
}

function CourseChoice({ form: { draft, set } }: PartProps): JSX.Element {
  const courses = useCourseChoices();
  const choose = (id: string): void => {
    const course = id === EVERY_COURSE ? null : courses.found(id);
    if (course !== undefined) {
      set({ course });
    }
  };
  const title = draft.course && (draft.course.title ?? FORM.chosenCourse);
  return (
    <RemoteSearchSelect
      label={FORM.course}
      placeholder={FORM.everyCourse}
      searchLabel={FORM.searchCourses}
      value={draft.course?.id ?? null}
      valueLabel={title ?? undefined}
      loadPage={courses.loadPage}
      errorText={() => FORM.coursesFailed}
      onChange={choose}
    />
  );
}

function Columns({ form: { draft, errors, set } }: PartProps): JSX.Element {
  const id = useId();
  return (
    <S.Group role="group" aria-labelledby={id}>
      <S.GroupName id={id}>{FORM.columns}</S.GroupName>
      <S.Columns>
        {REPORT_FIELDS.map((field) => (
          <Checkbox
            key={field}
            row
            label={columnText(field)}
            checked={draft.fields.includes(field)}
            onChange={(checked) => set({ fields: withField(draft.fields, field, checked) })}
          />
        ))}
      </S.Columns>
      {errors.fields ? <S.Wrong role="alert">{errors.fields}</S.Wrong> : null}
    </S.Group>
  );
}

interface SaveOrCancelProps {
  pending: boolean;
  onCancel: () => void;
}

const SaveOrCancel = ({ pending, onCancel }: SaveOrCancelProps): JSX.Element => (
  <S.Buttons>
    <Button type="submit" loading={pending} busyLabel={FORM.saving}>
      {FORM.save}
    </Button>
    <Button variant="secondary" disabled={pending} onClick={onCancel}>
      {FORM.cancel}
    </Button>
  </S.Buttons>
);

interface ReportFormProps extends PartProps {
  /** False for who may see teams alone. */
  groups: boolean;
  onCancel: () => void;
}

/** Whom a report is about, its columns, and whether others can open it. */
export function ReportForm({ form, groups, onCancel }: ReportFormProps): JSX.Element {
  const { draft, errors, set, changes, save } = form;
  const submit = (event: FormEvent): void => {
    event.preventDefault();
    save();
  };
  return (
    <SectionCard title={FORM.title}>
      <Form noValidate aria-label={FORM.title} onSubmit={submit}>
        <TextField
          label={FORM.name}
          placeholder={FORM.nameHint}
          value={draft.name}
          maxLength={SAVED_REPORT_LIMITS.name}
          autoComplete="off"
          error={errors.name}
          onChange={(event) => set({ name: event.target.value })}
        />
        <Select
          label={FORM.status}
          options={STATUSES}
          value={draft.status}
          onChange={(status) => set({ status: LearnerStatus.parse(status) })}
        />
        <S.Group>
          <S.GroupName>{groups ? FORM.among : FORM.amongTeams}</S.GroupName>
          <AmongFilter chosen={draft.among} groups={groups} onChoose={(among) => set({ among })} />
        </S.Group>
        <CourseChoice form={form} />
        <Columns form={form} />
        <Switch {...FORM.shared} checked={draft.shared} onChange={(shared) => set({ shared })} />
        <SaveOrCancel pending={changes.pending} onCancel={onCancel} />
      </Form>
    </SectionCard>
  );
}
