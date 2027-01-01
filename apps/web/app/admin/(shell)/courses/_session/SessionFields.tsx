'use client';

import { MAX_ITEM_DESCRIPTION_LENGTH, MAX_TITLE_LENGTH } from '@open-lms/contracts';
import { TextArea, TextField } from '@open-lms/maker-ui';
import type { JSX, ReactNode } from 'react';
import { Quiet, Stack } from '../_sessions/styles';
import { TITLE_FIELD, type AddSession } from './useAddSession';

const COPY = {
  title: 'Title',
  titleExample: 'What learners see',
  description: 'Short description',
  descriptionExample: 'What people do there',
  dates: 'Save the course, then add the dates on its page.',
} as const;

/** What a classroom session is called. `into`: which module it goes to, where that is asked. */
export const SessionFields = ({
  form,
  into,
}: {
  form: AddSession;
  into?: ReactNode;
}): JSX.Element => (
  <Stack>
    <TextField
      id={TITLE_FIELD}
      label={COPY.title}
      placeholder={COPY.titleExample}
      maxLength={MAX_TITLE_LENGTH}
      value={form.values.title}
      error={form.error}
      onChange={(event) => form.set({ title: event.target.value })}
    />
    <TextArea
      label={COPY.description}
      placeholder={COPY.descriptionExample}
      rows={2}
      maxLength={MAX_ITEM_DESCRIPTION_LENGTH}
      value={form.values.description}
      onChange={(event) => form.set({ description: event.target.value })}
    />
    {into}
    <Quiet>{COPY.dates}</Quiet>
  </Stack>
);
