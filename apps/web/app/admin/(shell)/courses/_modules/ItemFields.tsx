'use client';

import { MAX_ITEM_DESCRIPTION_LENGTH, MAX_TITLE_LENGTH } from '@open-lms/contracts';
import { RadioGroup, Switch, TextArea, TextField } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { DoneFields, UrlField } from '../_form/CourseFields';
import { LINK_COPY } from '../_form/link-shown';
import { LinkFields } from '../_form/LinkFields';
import { PercentField } from '../_form/VideoFields';
import { fieldId } from '../_form/useCourseForm';
import type { DraftItem } from './draft';
import { EDITOR_COPY as C } from './editor-copy';
import { hasAddress, hasFile } from './item-form';
import { OpeningField } from './OpeningField';
import type { ItemForm } from './useItemForm';

const KINDS = [
  { value: 'link', label: C.link },
  { value: 'video', label: C.video },
] as const;

/** An item that is there cannot become a package here: that takes an upload to its module. */
const KindField = ({ form, item }: ItemFieldsProps): JSX.Element => (
  <RadioGroup
    label={C.kind}
    options={KINDS}
    value={form.values.kind}
    disabled={item.started}
    hint={item.started ? C.kindFixed : undefined}
    onChange={(kind) => form.choose(kind === 'video' ? 'video' : 'link')}
  />
);

function NameFields({ form }: ItemFieldsProps): JSX.Element {
  const { values, errors, set } = form;
  return (
    <>
      <TextField
        id={fieldId('title')}
        label={C.title}
        hint={C.itemTitleHint}
        maxLength={MAX_TITLE_LENGTH}
        value={values.title}
        error={errors.title}
        onChange={(event) => set({ title: event.target.value })}
      />
      <Switch
        label="Optional"
        checked={values.optional ?? false}
        onChange={(optional) => set({ optional })}
      />
      <OpeningField
        values={values.opens}
        error={errors.opens}
        onChange={(opens) => set({ opens })}
      />
      <TextArea
        id={fieldId('description')}
        label={C.description}
        hint={C.descriptionHint}
        rows={2}
        maxLength={MAX_ITEM_DESCRIPTION_LENGTH}
        value={values.description}
        error={errors.description}
        onChange={(event) => set({ description: event.target.value })}
      />
    </>
  );
}

export interface ItemFieldsProps {
  form: ItemForm;
  /** The item to change. */
  item: DraftItem;
}

/** What an item is, where it is, what it is called and when it is done. */
export function ItemFields(props: ItemFieldsProps): JSX.Element {
  const { form, item } = props;
  const { values, errors, set } = form;
  const fields = { values, errors, set, disabled: false };
  if (!hasAddress(item)) {
    return (
      <>
        <NameFields {...props} />
        {hasFile(item) ? <PercentField {...fields} /> : null}
      </>
    );
  }
  return (
    <>
      <KindField {...props} />
      <UrlField {...fields} linkHint={LINK_COPY.urlHint} takesEmbed onLink={form.makeLink} />
      {values.kind === 'link' ? <LinkFields {...fields} /> : null}
      <NameFields {...props} />
      <DoneFields {...fields} isFramed={values.openIn === 'frame'} />
    </>
  );
}
