'use client';

import { HAND_IN_WAYS, MAX_TITLE_LENGTH, type HandInWay } from '@open-lms/contracts';
import { Checkbox, Switch, TextArea, TextField } from '@open-lms/maker-ui';
import { useId, type JSX, type ReactNode } from 'react';
import { OpeningField } from '../_modules/OpeningField';
import { ASSIGNMENT_COPY as C, WAY_LABEL } from './assignment-copy';
import { assignmentField } from './assignment-lesson';
import { PeerFields } from './PeerFields';
import * as S from './styles';
import type { AssignmentForm } from './useAssignment';

const MAX_INSTRUCTIONS = 5000;

type Fields = Pick<AssignmentForm, 'values' | 'errors' | 'set'>;

function Ways({ values, errors, set }: Fields): JSX.Element {
  const errorId = useId();
  const toggle = (way: HandInWay, isOn: boolean) =>
    set({
      accepts: HAND_IN_WAYS.filter((one) => (one === way ? isOn : values.accepts.includes(one))),
    });
  return (
    <S.Ways aria-describedby={errors.accepts ? errorId : undefined}>
      <legend>{C.ways}</legend>
      {HAND_IN_WAYS.map((way, at) => (
        <Checkbox
          key={way}
          id={at === 0 ? assignmentField('accepts') : undefined}
          label={WAY_LABEL[way]}
          checked={values.accepts.includes(way)}
          onChange={(isOn) => toggle(way, isOn)}
        />
      ))}
      {errors.accepts ? (
        <S.Error id={errorId} role="alert">
          {errors.accepts}
        </S.Error>
      ) : null}
    </S.Ways>
  );
}

const Words = ({ values, errors, set }: Fields): JSX.Element => (
  <>
    <TextField
      id={assignmentField('title')}
      label={C.title}
      placeholder={C.titleExample}
      maxLength={MAX_TITLE_LENGTH}
      value={values.title}
      error={errors.title}
      onChange={(event) => set({ title: event.target.value })}
    />
    <TextArea
      id={assignmentField('instructions')}
      label={C.instructions}
      placeholder={C.instructionsExample}
      rows={5}
      maxLength={MAX_INSTRUCTIONS}
      value={values.instructions}
      error={errors.instructions}
      onChange={(event) => set({ instructions: event.target.value })}
    />
  </>
);

export interface AssignmentFieldsProps {
  form: Fields;
  /** Which module it goes to, where that is asked. */
  into?: ReactNode;
  /** Learners review each other already. */
  isFixed?: boolean;
}

/** What an assignment is called, what to do, and what learners can hand in. */
export function AssignmentFields({
  form,
  into,
  isFixed = false,
}: AssignmentFieldsProps): JSX.Element {
  const { values, errors, set } = form;
  return (
    <S.Fields>
      <Words {...form} />
      <Ways {...form} />
      {values.peers.byLearners ? null : (
        <Switch label={C.files} checked={values.files} onChange={(files) => set({ files })} />
      )}
      <PeerFields
        peers={values.peers}
        errors={errors.peers}
        isFixed={isFixed}
        set={(change) => set({ peers: { ...values.peers, ...change } })}
      />
      <Switch
        label={C.optional}
        checked={values.optional}
        onChange={(optional) => set({ optional })}
      />
      <OpeningField
        values={values.opens}
        error={errors.opens}
        onChange={(opens) => set({ opens })}
      />
      {into}
      <S.Note>{values.peers.byLearners ? C.byLearners : C.review}</S.Note>
    </S.Fields>
  );
}
