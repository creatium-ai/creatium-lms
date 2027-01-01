'use client';

import { Button, Notice, Spinner } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { lateScreen } from '../../../courses/_write/late-screen';
import type { WordsEditorProps } from '../../../courses/_write/_words/WordsEditor';
import { FORM } from '../_copy';
import { Waiting } from './styles';
import type { PolicyFormState } from './usePolicyForm';

const useEditorScreen = lateScreen<WordsEditorProps>(
  () => import('../../../courses/_write/_words/WordsEditor'),
);

/** The words of a policy, in the editor that lessons are written in. */
export function PolicyText({ form }: { form: PolicyFormState }): JSX.Element {
  const { screen: Editor, failedAt, load } = useEditorScreen();
  const { draft, errors, set } = form;
  if (Editor !== null) {
    return (
      <Editor
        {...FORM.text}
        start={draft.doc}
        error={errors.text}
        onChange={(doc) => set({ doc })}
      />
    );
  }
  return (
    <Waiting>
      {failedAt === null ? (
        <Spinner label={FORM.opening} />
      ) : (
        <Notice tone="warning" role="alert">
          {FORM.notOpened}{' '}
          <Button variant="tertiary" onClick={() => void load()}>
            {FORM.again}
          </Button>
        </Notice>
      )}
    </Waiting>
  );
}
