'use client';

import { MAX_SEARCH_LENGTH, MAX_SET_QUESTIONS } from '@open-lms/contracts';
import { Button, Checkbox, IconButton, Notice, SearchField, TrashIcon } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { chosenText, findFailed, moreText, removeText, SET_COPY as C } from './copy';
import { setFieldId } from './set-lesson';
import * as S from './styles';
import type { Bank } from './useBank';

interface ChooseProps {
  bank: Bank;
  chosen: readonly string[];
  error: string | undefined;
  onChange: (chosen: readonly string[]) => void;
}

interface FailedProps extends Pick<Bank, 'retry'> {
  failure: NonNullable<Bank['failure']>;
}

/** What is chosen, in the order it is asked. */
function Chosen({ bank, chosen, onChange }: Omit<ChooseProps, 'error'>): JSX.Element | null {
  if (chosen.length === 0) {
    return null;
  }
  return (
    <>
      <S.Note role="status">{chosenText(chosen.length)}</S.Note>
      <S.List aria-label={chosenText(chosen.length)}>
        {chosen.map((id) => {
          const words = bank.words.get(id) ?? C.notLoaded;
          return (
            <li key={id}>
              <span>{words}</span>
              <IconButton
                size="md"
                aria-label={removeText(words)}
                onClick={() => onChange(chosen.filter((one) => one !== id))}
              >
                <TrashIcon />
              </IconButton>
            </li>
          );
        })}
      </S.List>
    </>
  );
}

function NotFound({ bank }: Pick<ChooseProps, 'bank'>): JSX.Element {
  const nothing = bank.search === '' ? C.empty : C.none;
  return <S.Note role="status">{bank.loading ? C.loading : nothing}</S.Note>;
}

function Failed({ failure, retry }: FailedProps): JSX.Element {
  const again = (
    <Button size="sm" variant="secondary" onClick={retry}>
      {C.retry}
    </Button>
  );
  return (
    <Notice tone="warning" role="alert" action={again}>
      {findFailed(failure)}
    </Notice>
  );
}

function Found({ bank, chosen, onChange }: Omit<ChooseProps, 'error'>): JSX.Element {
  const { items, total, loading, failure } = bank;
  if (failure) {
    return <Failed failure={failure} retry={bank.retry} />;
  }
  if (items.length === 0) {
    return <NotFound bank={bank} />;
  }
  const isFull = chosen.length >= MAX_SET_QUESTIONS;
  return (
    <>
      <S.List aria-label={C.found} aria-busy={loading || undefined}>
        {items.map(({ id, text }) => {
          const isOn = chosen.includes(id);
          return (
            <li key={id}>
              <Checkbox
                row
                label={text}
                checked={isOn}
                disabled={isFull && !isOn}
                onChange={(on) =>
                  onChange(on ? [...chosen, id] : chosen.filter((one) => one !== id))
                }
              />
            </li>
          );
        })}
      </S.List>
      {total > items.length ? <S.Note>{moreText(items.length, total)}</S.Note> : null}
    </>
  );
}

/** Chooses questions of the bank one by one: a search, and what fits it. */
export function ChooseQuestions({ error, ...props }: ChooseProps): JSX.Element {
  return (
    <S.Group>
      <Chosen {...props} />
      <SearchField
        id={setFieldId('chosen')}
        aria-label={C.search}
        placeholder={C.search}
        size="md"
        maxLength={MAX_SEARCH_LENGTH}
        debounceMs={350}
        onChange={props.bank.find}
        // It searches as it is typed. Enter does not save the lesson around it.
        onKeyDown={(event) => event.key === 'Enter' && event.preventDefault()}
      />
      {error ? <S.Problem role="alert">{error}</S.Problem> : null}
      <Found {...props} />
    </S.Group>
  );
}
