'use client';

import {
  MAX_EMBED_LENGTH,
  MAX_ITEM_DESCRIPTION_LENGTH,
  MAX_TITLE_LENGTH,
} from '@open-lms/contracts';
import { TextArea, TextField } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { pasteEmbed } from '../_form/link-shown';
import { LinkFields } from '../_form/LinkFields';
import { PageNote } from '../_form/PageNote';
import * as S from '../_form/styles';
import { ITEM_COPY as C, TARGET_HINT, URL_HINT } from './copy';
import { isLaunched } from './item-form';
import { itemFieldId, type ItemForm } from './useAddItem';

type FieldsProps = Pick<ItemForm, 'values' | 'errors' | 'set' | 'makeLink' | 'busy'>;

const LENGTH_HINT = 'library-item-length-hint';

function LengthField({ values, errors, set, busy }: FieldsProps): JSX.Element {
  return (
    <S.Length aria-describedby={LENGTH_HINT}>
      <S.Legend>{C.length}</S.Legend>
      <S.Pair>
        <TextField
          id={itemFieldId('length')}
          label={C.minutes}
          inputMode="numeric"
          value={values.minutes}
          error={errors.length}
          readOnly={busy}
          onChange={(event) => set({ minutes: event.target.value })}
        />
        <TextField
          label={C.seconds}
          inputMode="numeric"
          value={values.seconds}
          aria-invalid={errors.length ? true : undefined}
          readOnly={busy}
          onChange={(event) => set({ seconds: event.target.value })}
        />
      </S.Pair>
      <S.Hint id={LENGTH_HINT}>{C.lengthHint}</S.Hint>
    </S.Length>
  );
}

function TargetField({ values, errors, set, busy }: FieldsProps): JSX.Element {
  return (
    <TextField
      id={itemFieldId('targetId')}
      label={C.targetId}
      hint={TARGET_HINT}
      required
      autoComplete="off"
      value={values.targetId}
      error={errors.targetId}
      readOnly={busy}
      onChange={(event) => set({ targetId: event.target.value })}
    />
  );
}

/** What the item opens: its link, and what only that type has. */
function ContentFields(props: FieldsProps): JSX.Element | null {
  const { values, errors, set, makeLink, busy } = props;
  const addressId = itemFieldId('url');
  if (values.kind === 'file') {
    // It is chosen over the form, and is another one only by a new upload.
    return null;
  }
  return (
    <>
      <TextField
        id={addressId}
        label={C.url}
        placeholder={C.urlExample}
        hint={URL_HINT[values.kind]}
        type="url"
        inputMode="url"
        required
        maxLength={MAX_EMBED_LENGTH}
        value={values.url}
        error={errors.url}
        // A read-only field still hears a paste.
        onPaste={busy ? undefined : pasteEmbed((url) => set({ url }))}
        readOnly={busy}
        onChange={(event) => set({ url: event.target.value })}
      />
      <PageNote {...{ values, addressId }} disabled={busy} onLink={makeLink} />
      {values.kind === 'link' ? <LinkFields values={values} set={set} disabled={busy} /> : null}
      {isLaunched(values.kind) ? <TargetField {...props} /> : null}
      {values.kind === 'video' ? <LengthField {...props} /> : null}
    </>
  );
}

/** Every field of a library item. Text is read-only during a save, so the focus stays. */
export function ItemFields(props: FieldsProps): JSX.Element {
  const { values, errors, set, busy } = props;
  return (
    <>
      <ContentFields {...props} />
      <TextField
        id={itemFieldId('title')}
        label={C.name}
        placeholder={C.nameHint}
        required
        maxLength={MAX_TITLE_LENGTH}
        value={values.title}
        error={errors.title}
        readOnly={busy}
        onChange={(event) => set({ title: event.target.value })}
      />
      <TextArea
        id={itemFieldId('description')}
        label={C.description}
        placeholder={C.descriptionHint}
        maxLength={MAX_ITEM_DESCRIPTION_LENGTH}
        rows={2}
        value={values.description}
        error={errors.description}
        readOnly={busy}
        onChange={(event) => set({ description: event.target.value })}
      />
    </>
  );
}
