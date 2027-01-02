'use client';

import {
  Button,
  Dialog,
  Notice,
  SearchSelect,
  Switch,
  TextArea,
  TextField,
} from '@open-lms/maker-ui';
import { useId, useMemo, type FormEvent, type JSX } from 'react';
import { Form } from '../../settings/sign-in/_screen/styles';
import { ADD, FORM as F } from '../_copy';
import { zoneOptions } from '../_state/zones';
import { AudienceFields } from './AudienceFields';
import * as S from './styles';
import { fieldId, useEvent, type EventForm, type EventFormProps } from './useEvent';

type LineName = 'title' | 'starts' | 'ends' | 'first' | 'last' | 'place' | 'link';

interface LineProps {
  form: EventForm;
  name: LineName;
  label: string;
  example?: string;
  type?: 'text' | 'url' | 'date' | 'datetime-local';
}

function Line({ form, name, label, example, type = 'text' }: LineProps): JSX.Element {
  const write = (text: string): void => {
    const change: Partial<Record<LineName, string>> = { [name]: text };
    form.set(change);
  };
  return (
    <TextField
      id={fieldId(name)}
      label={label}
      type={type}
      placeholder={example}
      autoComplete="off"
      value={form.draft[name]}
      error={form.errors[name]}
      onChange={(event) => write(event.target.value)}
    />
  );
}

const Days = ({ form }: { form: EventForm }): JSX.Element => (
  <S.Pair>
    <Line form={form} name="first" label={F.first} type="date" />
    <Line form={form} name="last" label={F.last} type="date" />
  </S.Pair>
);

function Times({ form }: { form: EventForm }): JSX.Element {
  const { zone } = form.draft;
  const zones = useMemo(() => zoneOptions(zone), [zone]);
  return (
    <>
      <S.Pair>
        <Line form={form} name="starts" label={F.starts} type="datetime-local" />
        <Line form={form} name="ends" label={F.ends} type="datetime-local" />
      </S.Pair>
      <SearchSelect
        label={F.zone}
        searchLabel={F.zoneSearch}
        options={zones}
        value={zone}
        onChange={(chosen) => form.set({ zone: chosen })}
      />
    </>
  );
}

function Fields({ form, forAll }: { form: EventForm; forAll: boolean }): JSX.Element {
  const { draft, errors, set } = form;
  return (
    <>
      <Line form={form} name="title" label={F.title} example={F.titleExample} />
      <Switch label={F.allDay} checked={draft.allDay} onChange={(allDay) => set({ allDay })} />
      {draft.allDay ? <Days form={form} /> : <Times form={form} />}
      <AudienceFields form={form} forAll={forAll} />
      <S.Pair>
        <Line form={form} name="place" label={F.place} example={F.placeExample} />
        <Line form={form} name="link" label={F.link} example={F.linkExample} type="url" />
      </S.Pair>
      <TextArea
        id={fieldId('note')}
        label={F.note}
        placeholder={F.noteExample}
        rows={3}
        value={draft.note}
        error={errors.note}
        onChange={(event) => set({ note: event.target.value })}
      />
    </>
  );
}

/** Adds an event, or changes one. */
export function EventDialog(props: EventFormProps): JSX.Element {
  const { was, forAll, changes, onClose } = props;
  const formId = useId();
  const form = useEvent(props);
  const { pending, said } = changes;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void form.submit();
  };
  return (
    <Dialog
      open
      dividers
      size="form"
      title={was ? was.title : ADD}
      busy={pending}
      onClose={onClose}
      actions={
        <>
          <Button variant="tertiary" disabled={pending} onClick={onClose}>
            {F.cancel}
          </Button>
          <Button type="submit" form={formId} loading={pending} busyLabel={F.saving}>
            {was ? F.save : F.add}
          </Button>
        </>
      }
    >
      <Form id={formId} noValidate onSubmit={submit}>
        <Fields form={form} forAll={forAll} />
        <div role="alert">
          {said?.tone === 'problem' ? <Notice tone="warning">{said.text}</Notice> : null}
        </div>
      </Form>
    </Dialog>
  );
}
