'use client';

import { CloseIcon } from '@open-lms/maker-ui';
import { useId, type ClipboardEvent, type JSX, type KeyboardEvent } from 'react';
import { VisuallyHidden } from '../_ui/parts';
import { PEOPLE as C } from './copy';
import { Box, Chip, Hint } from './chip-styles';
import { FieldLabel } from './setup-styles';
import type { EmailList } from './useEmails';
import type { TypedEmail } from './useTypedEmails';

const ENDS: readonly string[] = ['Enter', ',', ';', ' '];
const HAS_END = /[\s,;]/;

/** A phone's keyboard may name no key, so what ends an address is looked for in the text too. */
function onType(list: EmailList, text: string): void {
  if (HAS_END.test(text)) {
    list.take(text);
  } else {
    list.type(text);
  }
}

function onKeyDown(list: EmailList, event: KeyboardEvent<HTMLTextAreaElement>): void {
  const { key, nativeEvent } = event;
  if (nativeEvent.isComposing) {
    return;
  }
  // With nothing typed, Enter sends the invites, as in any other field.
  if (ENDS.includes(key) && list.draft.trim() !== '') {
    event.preventDefault();
    list.take(list.draft);
  } else if (key === 'Enter') {
    event.preventDefault();
    event.currentTarget.form?.requestSubmit();
  } else if (key === 'Backspace' && list.draft === '' && list.emails.length > 0) {
    list.remove(list.emails.length - 1);
  }
}

function onPaste(list: EmailList, event: ClipboardEvent<HTMLTextAreaElement>): void {
  event.preventDefault();
  const { value, selectionStart, selectionEnd } = event.currentTarget;
  const pasted = event.clipboardData.getData('text');
  list.take(`${value.slice(0, selectionStart)}${pasted}${value.slice(selectionEnd)}`);
}

interface OneProps {
  email: TypedEmail;
  disabled: boolean;
  onRemove: () => void;
}

const One = ({ email, disabled, onRemove }: OneProps): JSX.Element => (
  <Chip data-bad={email.ok ? undefined : ''}>
    {email.text}
    <button
      type="button"
      aria-label={`Remove ${email.text}`}
      disabled={disabled}
      onClick={onRemove}
    >
      <CloseIcon size={15} strokeWidth={1.75} />
    </button>
  </Chip>
);

const Chips = ({ list, disabled }: Pick<EmailChipsProps, 'list' | 'disabled'>): JSX.Element => (
  <ul aria-label={C.field}>
    {list.emails.map(({ text, ok }, index) => (
      <One
        key={text}
        email={{ text, ok }}
        disabled={disabled}
        onRemove={() => list.remove(index)}
      />
    ))}
  </ul>
);

interface EmailChipsProps {
  list: EmailList;
  disabled: boolean;
  /** Whether the page says already what is wrong. */
  told: boolean;
}

/** Every address becomes a chip as it is typed or pasted. One that is wrong is named below. */
export function EmailChips({ list, disabled, told }: EmailChipsProps): JSX.Element {
  const id = useId();
  const wrong = told ? undefined : list.emails.find((one) => !one.ok);
  return (
    <div>
      <FieldLabel htmlFor={id}>{C.field}</FieldLabel>
      <Box onClick={({ target, currentTarget }) => target === currentTarget && list.focus()}>
        <Chips list={list} disabled={disabled} />
        {/* An input cuts a long example off on a phone. This one goes on to a second line. */}
        <textarea
          rows={1}
          ref={list.field}
          id={id}
          inputMode="email"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder={list.emails.length === 0 ? C.example : undefined}
          aria-describedby={`${id}-hint`}
          readOnly={disabled}
          value={list.draft}
          onChange={(event) => onType(list, event.target.value)}
          onKeyDown={(event) => onKeyDown(list, event)}
          onPaste={(event) => onPaste(list, event)}
          onBlur={() => list.take(list.draft)}
        />
      </Box>
      <Hint id={`${id}-hint`} data-bad={wrong && ''}>
        {wrong ? C.bad(wrong.text) : C.hint}
      </Hint>
      <VisuallyHidden role="status">{list.said}</VisuallyHidden>
    </div>
  );
}
