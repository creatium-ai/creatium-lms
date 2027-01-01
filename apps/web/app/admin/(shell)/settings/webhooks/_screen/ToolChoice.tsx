'use client';

import { Select } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import * as C from '../_copy';
import type { WebhookTools } from '../_state/load';

const NONE = 'none';

export interface ToolChoiceProps {
  tools: WebhookTools;
  chosen: string | undefined;
  onChange: (toolId: string | undefined) => void;
}

/** Whose ids for people a webhook uses. Not asked while there is no tool. */
export function ToolChoice({ tools, chosen, onChange }: ToolChoiceProps): JSX.Element | null {
  return tools.length === 0 ? null : (
    <Select
      label={C.TOOL.label}
      hint={C.TOOL.hint}
      placeholder={C.TOOL.none}
      value={chosen ?? NONE}
      options={[
        { value: NONE, label: C.TOOL.none },
        ...tools.map(({ id, name }) => ({ value: id, label: name })),
      ]}
      onChange={(value) => onChange(value === NONE ? undefined : value)}
    />
  );
}
