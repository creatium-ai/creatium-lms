'use client';

import type { NewWebhookBody } from '@open-lms/contracts';
import { Notice, Select } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import * as C from '../_copy';
import type { IdChoices } from '../_state/load';

const OWN = 'own';
const DIRECTORY = 'directory';

/** Nothing in it: the webhook has ids of its own. */
export type ChosenIds = Pick<NewWebhookBody, 'toolId' | 'directoryIds'>;

const idsOf = (value: string): ChosenIds => {
  if (value === DIRECTORY) {
    return { directoryIds: true };
  }
  return value === OWN ? {} : { toolId: value };
};

export interface IdsChoiceProps {
  choices: IdChoices;
  chosen: ChosenIds;
  onChange: (ids: ChosenIds) => void;
}

/** Whose ids for people a webhook has. Not asked while there are only its own. */
export function IdsChoice({ choices, chosen, onChange }: IdsChoiceProps): JSX.Element | null {
  const { tools, directory } = choices;
  if (tools.length === 0 && !directory) {
    return null;
  }
  const isDirectory = chosen.directoryIds === true;
  return (
    <>
      <Select
        label={C.IDS.label}
        hint={C.IDS.hint}
        placeholder={C.IDS.own}
        value={isDirectory ? DIRECTORY : (chosen.toolId ?? OWN)}
        options={[
          { value: OWN, label: C.IDS.own },
          ...tools.map(({ id, name }) => ({ value: id, label: name })),
          // Last, as it is the one that tells who somebody is.
          ...(directory ? [{ value: DIRECTORY, label: C.IDS.directory }] : []),
        ]}
        onChange={(value) => onChange(idsOf(value))}
      />
      {isDirectory ? <Notice tone="warning">{C.IDS.warning}</Notice> : null}
    </>
  );
}
