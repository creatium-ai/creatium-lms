'use client';

import { MAX_EMBED_LENGTH, MAX_TITLE_LENGTH } from '@open-lms/contracts';
import { CheckIcon, Notice, Switch, TextField } from '@open-lms/maker-ui';
import type { JSX, ReactNode } from 'react';
import { FORM_COPY } from '../../_form/form-copy';
import { asksToRecord, pasteEmbed } from '../../_form/link-shown';
import { fieldId } from '../../_form/useCourseForm';
import { LengthFields } from '../../_form/VideoFields';
import { ADD_COPY as C } from './add-copy';
import * as S from './add-styles';
import { Formats } from './format-styles';
import { AddIcon } from './icons';
import { MoreSettings } from './MoreSettings';
import type { AddForm } from './useAddForm';

const WAYS = (['link', 'embed', 'upload'] as const).map((value) => ({
  value,
  label: (
    <>
      <AddIcon name={value} />
      {C[value]}
    </>
  ),
}));

const FORMATS = WAYS.filter(({ value }) => value !== 'upload');

/** An http address of a file: a browser may not play it on a page that came over https. */
const isMixed = ({ values }: AddForm): boolean =>
  values.kind === 'video' && /^\s*http:/i.test(values.url);

/** A coach and a roleplay are talked to. Without the microphone they are of no use. */
const isSpoken = ({ kind }: AddForm): boolean => kind === 'coach' || kind === 'roleplay';

/** The browser asks a learner once for the whole LMS, so this is what keeps a site from it. */
function RecordField({ form }: { form: AddForm }): JSX.Element | null {
  const { values, set } = form;
  return values.kind === 'link' && asksToRecord(values) ? (
    <Switch
      label={C.mayRecord}
      description={isSpoken(form) ? C.mayRecordHint : undefined}
      checked={values.mayRecord}
      onChange={(mayRecord) => set({ mayRecord })}
    />
  ) : null;
}

const Recognized = (): JSX.Element => (
  <S.Recognized>
    <CheckIcon size={18} />
    <span>
      <b>{C.recognized}</b> {C.keeps}
    </span>
  </S.Recognized>
);

function WayField({ form }: { form: AddForm }): JSX.Element {
  const ways = form.kind === 'video' ? WAYS : FORMATS;
  return (
    <Formats
      aria-label={C.format}
      options={ways}
      value={form.isUpload ? 'upload' : form.format}
      onChange={(next) => form.switchTo(ways.find(({ value }) => value === next)?.value ?? 'link')}
    />
  );
}

function AddressField({ form }: { form: AddForm }): JSX.Element {
  const { format, kind, values, errors, set, isRecognized } = form;
  const hint = kind === 'video' && format === 'link' && values.kind === 'link' ? C.videoHint : '';
  return (
    <>
      <TextField
        id={fieldId('url')}
        aria-label={C[format]}
        placeholder={format === 'link' ? C.linkExample : C.embedExample}
        hint={hint || undefined}
        inputMode={format === 'link' ? 'url' : 'text'}
        autoComplete="off"
        spellCheck={false}
        // A limit would cut a pasted code without a word. Too long is said on adding.
        maxLength={MAX_EMBED_LENGTH}
        value={values.url}
        error={errors.url}
        onPaste={pasteEmbed((url) => set({ url }))}
        onChange={(event) => set({ url: event.target.value })}
      />
      <S.Said aria-live="polite">{isRecognized ? <Recognized /> : null}</S.Said>
      {isSpoken(form) ? <RecordField form={form} /> : null}
      {isMixed(form) ? <Notice tone="warning">{FORM_COPY.mixed}</Notice> : null}
    </>
  );
}

export interface LessonFieldsProps {
  form: AddForm;
  /** Which module it goes to, where there is more than one. */
  into: ReactNode;
  /** Choosing and sending a file, for a video that is not somewhere yet. */
  upload: ReactNode;
  /** A file is on its way or in, so there is nothing else to choose. */
  isSending: boolean;
}

/** A lesson that is somewhere already: where, what it is called, and what is set for it. */
export function LessonFields(props: LessonFieldsProps): JSX.Element {
  const { form, upload, isSending } = props;
  return (
    <S.Steps>
      {isSending ? null : (
        <S.Address>
          <WayField form={form} />
          {form.isUpload ? null : <AddressField form={form} />}
        </S.Address>
      )}
      {form.isUpload ? upload : <TypedFields {...props} />}
    </S.Steps>
  );
}

function TypedFields({ form, into }: LessonFieldsProps): JSX.Element {
  const { values, errors, set } = form;
  const fields = { values, errors, set, disabled: false };
  return (
    <>
      {values.kind === 'video' ? <LengthFields {...fields} /> : null}
      <S.Two>
        <TextField
          id={fieldId('title')}
          label={C.name}
          placeholder={C.nameExample}
          maxLength={MAX_TITLE_LENGTH}
          value={values.title}
          error={errors.title}
          onChange={(event) => set({ title: event.target.value })}
        />
        {into}
      </S.Two>
      {isSpoken(form) ? null : <RecordField form={form} />}
      <MoreSettings form={form} />
    </>
  );
}
