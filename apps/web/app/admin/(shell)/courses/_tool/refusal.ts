import type { ChangeToolResult } from '../_actions/tool';
import { failureText } from '../_copy/reasons';
import { FIELD_ERRORS } from '../_form/form-copy';
import { CHANGE_COPY as C } from './change-copy';
import { TOOL_COPY } from './tool-copy';

/** What the form says after a change that was refused, and at which place. */
export interface Refusal {
  link?: string;
  form?: string;
}

export function refusalOf(result: Exclude<ChangeToolResult, { kind: 'saved' }>): Refusal {
  switch (result.kind) {
    case 'wrong_link':
      return { link: C.urlWrong };
    case 'long_link':
      return { link: FIELD_ERRORS.urlTooLong };
    case 'wrong_tool':
      return { form: TOOL_COPY.toolRefused };
    default:
      return { form: failureText(result, C.conflict) };
  }
}
