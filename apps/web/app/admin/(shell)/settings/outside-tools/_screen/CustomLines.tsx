'use client';

import { Notice, TextArea } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { CUSTOM as C, faultText } from '../_copy/custom';
import { fitsLines, hasVariable, readCustom } from '../_state/custom';
import type { OutsideTool } from '../_state/tool';
import { Below } from './styles';
import type { ToolForm } from './useToolForm';

function errorOf({ wrong, values }: ToolForm): string | undefined {
  const read = readCustom(values.custom);
  return wrong.includes('custom') && !read.ok ? faultText(read.fault) : undefined;
}

/** The custom parameters: one `name=value` on each line. */
export function CustomLines({
  form,
  tool,
}: {
  form: ToolForm;
  tool: OutsideTool | null;
}): JSX.Element {
  if (tool && !fitsLines(tool.custom)) {
    return <Notice>{C.kept}</Notice>;
  }
  return (
    <div>
      <TextArea
        id={form.idOf('custom')}
        label={C.label}
        hint={C.hint}
        placeholder={C.placeholder}
        error={errorOf(form)}
        value={form.values.custom}
        rows={2}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        onChange={(event) => form.set({ custom: event.target.value })}
      />
      <Below role="status">
        {hasVariable(form.values.custom) ? <Notice>{C.variable}</Notice> : null}
      </Below>
    </div>
  );
}
