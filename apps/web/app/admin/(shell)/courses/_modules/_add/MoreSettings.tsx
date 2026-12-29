'use client';

import { MAX_ITEM_DESCRIPTION_LENGTH } from '@open-lms/contracts';
import { Switch, TextArea } from '@open-lms/maker-ui';
import { useId, useState, type JSX } from 'react';
import { DoneFields } from '../../_form/CourseFields';
import { LINK_COPY } from '../../_form/link-shown';
import { fieldId } from '../../_form/useCourseForm';
import { PercentField } from '../../_form/VideoFields';
import { EDITOR_COPY } from '../editor-copy';
import { ADD_COPY as C } from './add-copy';
import * as S from './add-styles';
import { settingsText } from './adding';
import type { AddForm } from './useAddForm';

function Settings({ form }: { form: AddForm }): JSX.Element {
  const { values, errors, set, canBeFile, setFile } = form;
  const fields = { values, errors, set, disabled: false };
  const isFile = values.kind === 'video';
  const isFramed = values.openIn === 'frame';
  return (
    <>
      {canBeFile ? (
        <Switch label={C.isFile} description={C.isFileHint} checked={isFile} onChange={setFile} />
      ) : null}
      {isFile ? (
        <PercentField {...fields} />
      ) : (
        <>
          <Switch
            label={LINK_COPY.frame}
            checked={isFramed}
            onChange={(on) => set({ openIn: on ? 'frame' : 'tab' })}
          />
          <DoneFields {...fields} isFramed={isFramed} />
        </>
      )}
      <TextArea
        id={fieldId('description')}
        label={EDITOR_COPY.description}
        hint={EDITOR_COPY.descriptionHint}
        rows={2}
        maxLength={MAX_ITEM_DESCRIPTION_LENGTH}
        value={values.description}
        error={errors.description}
        onChange={(event) => set({ description: event.target.value })}
      />
    </>
  );
}

/** Where it opens and when it is done, in a line, with the fields for that behind "Change". */
export function MoreSettings({ form }: { form: AddForm }): JSX.Element {
  const id = useId();
  const [isWanted, setWanted] = useState(false);
  const { percent, description } = form.errors;
  // What has to be put right is never behind a button.
  const isWrong = (percent ?? description) !== undefined;
  const isOpen = isWanted || isWrong;
  return (
    <S.Steps>
      <S.Summary>
        {settingsText(form.values)}
        <S.TextButton
          type="button"
          aria-expanded={isOpen}
          aria-controls={isOpen ? id : undefined}
          onClick={() => setWanted(!isWanted)}
        >
          {isOpen ? C.hide : C.change}
        </S.TextButton>
      </S.Summary>
      {isOpen ? (
        <S.Steps id={id}>
          <Settings form={form} />
        </S.Steps>
      ) : null}
    </S.Steps>
  );
}
