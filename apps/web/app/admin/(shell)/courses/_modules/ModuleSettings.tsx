'use client';

import { useState, type JSX, type RefObject } from 'react';
import type { DraftModule } from './draft';
import { EDITOR_COPY as C } from './editor-copy';
import { LessonDialog } from './LessonDialog';
import { checkOpening, openingValues } from './opening';
import { OPENING_ID, OpeningField } from './OpeningField';

export interface ModuleSettingsProps {
  module: DraftModule;
  onSave: (opens: DraftModule['opens']) => void;
  onClose: () => void;
  returnFocus: RefObject<HTMLElement | null>;
}

/** What is set for a whole module: when it opens. */
export function ModuleSettings({ module, onSave, ...dialog }: ModuleSettingsProps): JSX.Element {
  const [values, setValues] = useState(() => openingValues(module.opens));
  const [error, setError] = useState<string>();
  const submit = () => {
    const checked = checkOpening(values, module.opens);
    if (checked.ok) {
      onSave(checked.opens);
      return;
    }
    setError(checked.error);
    document.getElementById(OPENING_ID)?.focus();
  };
  return (
    <LessonDialog {...dialog} title={C.moduleSettings} onSubmit={submit}>
      <OpeningField
        values={values}
        error={error}
        onChange={(next) => {
          setError(undefined);
          setValues(next);
        }}
      />
    </LessonDialog>
  );
}
