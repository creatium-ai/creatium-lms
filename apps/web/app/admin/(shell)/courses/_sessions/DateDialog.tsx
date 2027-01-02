'use client';

import { Button, Dialog, Notice, SearchSelect, Switch, TextField } from '@open-lms/maker-ui';
import { useId, useMemo, type FormEvent, type JSX } from 'react';
import { Form } from '../_form/styles';
import { FIELD as F, SESSIONS_COPY as C } from './copy';
import type { DateDraft } from './date-draft';
import * as S from './styles';
import { dateField, useDate, type DateForm, type DateFormProps } from './useDate';
import { zoneOptions } from './zones';

const MAX_LINE = 200;

interface LineProps extends Pick<DateForm, 'draft' | 'errors' | 'set'> {
  name: Exclude<keyof DateDraft, 'zone' | 'meetingRoom'>;
  label: string;
  example?: string;
  hint?: string;
  type?: 'text' | 'url' | 'datetime-local';
}

const Line = ({ draft, errors, set, name, label, example, hint, type }: LineProps): JSX.Element => (
  <TextField
    label={label}
    hint={hint}
    id={dateField(name)}
    type={type ?? 'text'}
    placeholder={example}
    maxLength={type ? undefined : MAX_LINE}
    autoComplete="off"
    inputMode={name === 'places' ? 'numeric' : undefined}
    value={draft[name]}
    error={errors[name]}
    onChange={(event) => set({ [name]: event.target.value })}
  />
);

interface Room {
  /** The company has a meeting room that opens, so a date can be in it. */
  hasRoom: boolean;
  /** The date is in it already. It can leave, also once the room does not open any more. */
  wasInRoom: boolean;
}

/** In the company's meeting room where it has one, or at a link. */
function Online({ hasRoom, wasInRoom, ...form }: DateForm & Room): JSX.Element {
  const isInRoom = form.draft.meetingRoom === true;
  return (
    <>
      {hasRoom || wasInRoom ? (
        <Switch
          label={F.room}
          description={hasRoom ? F.roomHint : F.roomClosed}
          checked={isInRoom}
          onChange={(meetingRoom) => form.set({ meetingRoom })}
        />
      ) : null}
      {isInRoom ? null : (
        <Line
          {...form}
          name="link"
          label={F.link}
          example={F.linkExample}
          hint={F.linkHint}
          type="url"
        />
      )}
    </>
  );
}

function Fields({ hasRoom, wasInRoom, ...form }: DateForm & Room): JSX.Element {
  const { zone } = form.draft;
  const zones = useMemo(() => zoneOptions(zone), [zone]);
  return (
    <>
      <S.Pair>
        <Line {...form} name="starts" label={F.starts} type="datetime-local" />
        <Line {...form} name="ends" label={F.ends} type="datetime-local" />
      </S.Pair>
      <SearchSelect
        label={F.zone}
        searchLabel={F.zoneSearch}
        options={zones}
        value={zone}
        onChange={(chosen) => form.set({ zone: chosen })}
      />
      <Line {...form} name="place" label={F.place} example={F.placeExample} />
      <Online {...form} hasRoom={hasRoom} wasInRoom={wasInRoom} />
      <S.Pair>
        <Line {...form} name="places" label={F.places} example={F.placesExample} />
        <Line {...form} name="leader" label={F.leader} example={F.leaderExample} />
      </S.Pair>
    </>
  );
}

interface DateDialogProps extends DateFormProps, Pick<Room, 'hasRoom'> {
  onClose: () => void;
}

/** Adds a date to a classroom session, or changes one that is still to come. */
export function DateDialog({ onClose, hasRoom, ...props }: DateDialogProps): JSX.Element {
  const formId = useId();
  const form = useDate(props);
  const isNew = props.was === null;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void form.submit();
  };
  return (
    <Dialog
      open
      dividers
      size="form"
      title={isNew ? C.addTitle : C.changeTitle}
      busy={form.saving}
      onClose={onClose}
      actions={
        <>
          <Button variant="tertiary" disabled={form.saving} onClick={onClose}>
            {C.close}
          </Button>
          <Button type="submit" form={formId} loading={form.saving} busyLabel={C.saving}>
            {isNew ? C.add : C.save}
          </Button>
        </>
      }
    >
      <Form id={formId} noValidate data-in-dialog onSubmit={submit}>
        <Fields {...form} hasRoom={hasRoom} wasInRoom={props.was?.meetingRoom === true} />
        {isNew ? null : <S.Quiet>{C.tells}</S.Quiet>}
        <div role="alert">
          {form.problem ? <Notice tone="warning">{form.problem}</Notice> : null}
        </div>
      </Form>
    </Dialog>
  );
}
