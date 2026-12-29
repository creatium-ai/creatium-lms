import type { CustomFault } from '../_state/custom';

export const CUSTOM = {
  label: 'Custom parameters',
  hint: 'Only if the tool asks for them. One on each line, like level=beginner.',
  placeholder: 'level=beginner',
  variable:
    'A value that starts with $ is sent as it is written. We do not put data about the learner in its place.',
  kept: 'This tool has custom parameters that do not fit in this form. They were set through the API, and are kept.',
} as const;

const TOO_MANY = 'Enter at most 50 custom parameters.';
const WRONG_LINE: Readonly<Record<Exclude<CustomFault['kind'], 'too_many'>, string>> = {
  no_equals: ' has no =. Write it like level=beginner.',
  name: ': a name can have letters from A to Z, digits and _, up to 64 in all.',
  twice: ' has a name that is there already.',
  value: ' has a value we cannot use. Enter up to 1,024 characters of plain text.',
};

export const faultText = (fault: CustomFault): string =>
  fault.kind === 'too_many' ? TOO_MANY : `Line ${fault.line}${WRONG_LINE[fault.kind]}`;
