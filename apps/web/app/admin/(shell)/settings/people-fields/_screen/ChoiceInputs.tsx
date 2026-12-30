import { OWN_FIELD_LIMITS } from '@open-lms/contracts';
import { Menu, PlusIcon, TextField, type MenuEntry } from '@open-lms/maker-ui';
import { useId, useState, type JSX, type KeyboardEvent } from 'react';
import { TouchButton } from '../../../../_ui/TouchButton';
import * as C from '../_copy/form';
import type { ChoiceDraft } from '../_state/draft';
import { PasteList } from './PasteList';
import * as S from './styles';
import type { Choices } from './useChoices';

interface ChoiceInputProps {
  choice: ChoiceDraft;
  /** From 0. */
  place: number;
  form: Choices;
  error?: string;
}

function menuOf({ choice, place, form }: ChoiceInputProps): MenuEntry[] {
  const last = form.choices.length - 1;
  const { up, down, remove } = C.CHOICE_MENU;
  return [
    { id: 'up', label: up, disabled: place === 0, onSelect: () => form.move(choice, place - 1) },
    {
      id: 'down',
      label: down,
      disabled: place === last,
      onSelect: () => form.move(choice, place + 1),
    },
    { id: 'remove', label: remove, danger: true, onSelect: () => form.remove(choice) },
  ];
}

function ChoiceInput(props: ChoiceInputProps): JSX.Element {
  const { choice, place, form, error } = props;
  const label = C.choiceLabel(place + 1);
  // Enter goes on to the next choice. It would send the form, with a list that is only half there.
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
      event.preventDefault();
      if (choice.name.trim() !== '' && !form.isFull) {
        form.add(place);
      }
    }
  };
  return (
    <S.ChoiceRow data-choice={choice.key}>
      <TextField
        aria-label={label}
        value={choice.name}
        maxLength={OWN_FIELD_LIMITS.optionName}
        autoComplete="off"
        error={error}
        onKeyDown={onKeyDown}
        onChange={(event) => form.rename(choice, event.target.value)}
      />
      <S.Beside>
        <Menu label={C.actionsFor(choice.name.trim() || label)} items={menuOf(props)} />
      </S.Beside>
    </S.ChoiceRow>
  );
}

export interface ChoiceInputsProps {
  form: Choices;
  /** By the key of the choice. */
  errors: Readonly<Record<string, string>>;
  hint?: string;
}

/** The choices of a list, in their order. */
export function ChoiceInputs({ form, errors, hint }: ChoiceInputsProps): JSX.Element {
  const title = useId();
  const [pasting, setPasting] = useState(false);
  return (
    <S.Group role="group" aria-labelledby={title}>
      <S.GroupName id={title}>{C.CHOICES}</S.GroupName>
      {hint ? <S.Soft>{hint}</S.Soft> : null}
      <S.ChoiceRows>
        {form.choices.map((choice, place) => (
          <ChoiceInput key={choice.key} {...{ choice, place, form }} error={errors[choice.key]} />
        ))}
      </S.ChoiceRows>
      <S.Buttons data-add-choice>
        <TouchButton
          variant="secondary"
          startIcon={<PlusIcon />}
          disabled={form.isFull}
          onClick={() => form.add()}
        >
          {C.ADD_CHOICE}
        </TouchButton>
        {pasting || form.isFull ? null : (
          <TouchButton variant="tertiary" onClick={() => setPasting(true)}>
            {C.PASTE.open}
          </TouchButton>
        )}
      </S.Buttons>
      {pasting ? <PasteList onPaste={form.paste} onClose={() => setPasting(false)} /> : null}
      <S.Soft role="status">{form.said || (form.isFull ? C.LIST_FULL : '')}</S.Soft>
    </S.Group>
  );
}
