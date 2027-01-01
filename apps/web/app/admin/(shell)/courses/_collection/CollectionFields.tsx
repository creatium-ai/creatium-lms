'use client';

import {
  EntriesSeenBy,
  MAX_ENTRIES_NEEDED,
  MAX_ITEM_DESCRIPTION_LENGTH,
  MAX_TITLE_LENGTH,
} from '@open-lms/contracts';
import { Select, Switch, TextField } from '@open-lms/maker-ui';
import type { JSX, ReactNode } from 'react';
import { Lines } from '../_form/styles';
import { useAnswersEntries } from './AnswersEntries';
import { COLLECTION_COPY as C, neededText, SEEN_LABEL } from './collection-copy';
import { FormFields } from './FormFields';
import { GroupFields } from './GroupFields';
import * as S from './styles';
import { collectionField, type CollectionForm } from './useCollection';

const SEEN = EntriesSeenBy.options.map((who) => ({ value: who, label: SEEN_LABEL[who] }));
const NEEDED = Array.from({ length: MAX_ENTRIES_NEEDED }, (_, index) => ({
  value: String(index + 1),
  label: neededText(index + 1),
}));

/** Who reads the entries, and when the lesson is done. */
function Settings({
  form: { values, set, opensUp, opensGroups },
}: {
  form: CollectionForm;
}): JSX.Element {
  const answers = useAnswersEntries();
  return (
    <>
      <Select
        label={C.seenBy}
        hint={opensUp ? C.staysPrivate : undefined}
        options={SEEN}
        value={values.seenBy}
        onChange={(value) => set({ seenBy: EntriesSeenBy.parse(value) })}
      />
      <GroupFields values={values} set={set} opensGroups={opensGroups} />
      <Switch
        label={C.approval}
        description={values.approval && !answers ? C.approvedBy : undefined}
        checked={values.approval}
        onChange={(approval) => set({ approval })}
      />
      <Select
        label={C.needed}
        options={NEEDED}
        value={String(values.entriesNeeded)}
        onChange={(value) => set({ entriesNeeded: Number(value) })}
      />
      <Switch
        label={C.optional}
        checked={values.optional}
        onChange={(optional) => set({ optional })}
      />
    </>
  );
}

export interface CollectionFieldsProps {
  form: CollectionForm;
  /** Which module it goes to, where that is asked. */
  into?: ReactNode;
}

/** What a collection is called, the form people fill in, and who reads what comes in. */
export function CollectionFields({ form, into }: CollectionFieldsProps): JSX.Element {
  const { values, errors, set } = form;
  return (
    <S.Fields>
      <TextField
        id={collectionField('title')}
        label={C.title}
        placeholder={C.titleExample}
        maxLength={MAX_TITLE_LENGTH}
        value={values.title}
        error={errors.title}
        onChange={(event) => set({ title: event.target.value })}
      />
      <Lines
        label={C.about}
        placeholder={C.aboutExample}
        rows={2}
        maxLength={MAX_ITEM_DESCRIPTION_LENGTH}
        value={values.about}
        onChange={(event) => set({ about: event.target.value })}
      />
      <FormFields form={form} />
      <Settings form={form} />
      {into}
    </S.Fields>
  );
}
