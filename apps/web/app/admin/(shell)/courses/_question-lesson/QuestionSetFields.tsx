'use client';

import { MAX_QUESTION_TRIES, MAX_TITLE_LENGTH } from '@open-lms/contracts';
import { RadioGroup, SearchSelect, Select, Switch, TextField } from '@open-lms/maker-ui';
import { useEffect, type JSX, type ReactNode } from 'react';
import { ChooseQuestions } from './ChooseQuestions';
import { inCategoryText, SET_COPY as C } from './copy';
import { setFieldId } from './set-lesson';
import * as S from './styles';
import { useBank, type Bank } from './useBank';
import type { QuestionSetForm } from './useQuestionSet';

type Fields = Pick<QuestionSetForm, 'values' | 'errors' | 'set' | 'setInCategory'>;

const SOURCES = [
  { value: 'chosen', label: C.chosen },
  { value: 'category', label: C.category },
];
const NO_LIMIT = 'none';
const TRIES = [
  { value: NO_LIMIT, label: C.noLimit },
  ...Array.from({ length: MAX_QUESTION_TRIES }, (_, at) => {
    const value = String(at + 1);
    return { value, label: value };
  }),
];

/** A category, and how many of it each try gets. */
function FromCategory({ values, errors, set, bank }: Fields & { bank: Bank }): JSX.Element {
  const { category } = values;
  // One that is kept stays in the list, also when no question has it any more.
  const names = new Set([...bank.categories, ...(category === null ? [] : [category])]);
  return (
    <S.Pair>
      <SearchSelect
        id={setFieldId('category')}
        label={C.pickCategory}
        placeholder={C.categoryExample}
        hint={bank.inCategory === null ? undefined : inCategoryText(bank.inCategory)}
        options={[...names].map((name) => ({ value: name, label: name }))}
        value={category}
        error={errors.category}
        onChange={(name) => set({ category: name })}
      />
      <TextField
        id={setFieldId('count')}
        label={C.count}
        hint={C.countHint}
        placeholder={C.countExample}
        inputMode="numeric"
        autoComplete="off"
        maxLength={2}
        value={values.count}
        error={errors.count}
        onChange={(event) => set({ count: event.target.value })}
      />
    </S.Pair>
  );
}

/** When it is passed, how often it can be tried, and what is shown on the way. */
function Settings({ values, errors, set }: Fields): JSX.Element {
  return (
    <>
      <S.Pair>
        <TextField
          id={setFieldId('passPercent')}
          label={C.passPercent}
          placeholder={C.passExample}
          inputMode="numeric"
          autoComplete="off"
          maxLength={3}
          value={values.passPercent}
          error={errors.passPercent}
          onChange={(event) => set({ passPercent: event.target.value })}
        />
        <Select
          label={C.tries}
          options={TRIES}
          value={values.tries === null ? NO_LIMIT : String(values.tries)}
          onChange={(value) => set({ tries: value === NO_LIMIT ? null : Number(value) })}
        />
      </S.Pair>
      <Switch
        label={C.showAnswers}
        checked={values.showAnswers}
        onChange={(showAnswers) => set({ showAnswers })}
      />
      <Switch
        label={C.optional}
        checked={values.optional}
        onChange={(optional) => set({ optional })}
      />
    </>
  );
}

export interface QuestionSetFieldsProps {
  form: Fields;
  /** Which module it goes to, where that is asked. */
  into?: ReactNode;
}

/** What a lesson of questions is called, what it asks, and when it is passed. */
export function QuestionSetFields({ form, into }: QuestionSetFieldsProps): JSX.Element {
  const { values, errors, set, setInCategory } = form;
  const bank = useBank(values.chosen, values.source === 'category' ? values.category : null);
  const { inCategory } = bank;
  useEffect(() => setInCategory(inCategory), [inCategory, setInCategory]);
  return (
    <S.Fields>
      <TextField
        id={setFieldId('title')}
        label={C.title}
        placeholder={C.titleExample}
        maxLength={MAX_TITLE_LENGTH}
        value={values.title}
        error={errors.title}
        onChange={(event) => set({ title: event.target.value })}
      />
      <RadioGroup
        label={C.source}
        options={SOURCES}
        value={values.source}
        onChange={(value) => set({ source: value === 'category' ? 'category' : 'chosen' })}
      />
      {values.source === 'category' ? (
        <FromCategory {...form} bank={bank} />
      ) : (
        <ChooseQuestions
          bank={bank}
          chosen={values.chosen}
          error={errors.chosen}
          onChange={(chosen) => set({ chosen })}
        />
      )}
      <Settings {...form} />
      {into}
    </S.Fields>
  );
}
