import type { JSX, ReactNode } from 'react';
import { FieldError } from '../../internal';
import type { ColorPickerLabels } from './colorLabels';
import { HexInput, HexRow, PreviewSwatch } from './ColorPicker.styles';
import { parseHex } from './colorModel';
import type { HexDraft } from './useHexDraft';

/** Room for a pasted code with spaces in it, which are dropped. */
const PASTED_MAX = 24;

export interface HexFieldProps {
  action?: ReactNode;
  id: string;
  value: string;
  draft: HexDraft;
  labels: ColorPickerLabels;
  describedBy?: string;
  disabled?: boolean;
}

/** Live preview swatch and the hex text field; the swatch follows valid typing. */
export function HexField({
  action,
  id,
  value,
  draft,
  labels,
  describedBy,
  disabled,
}: HexFieldProps): JSX.Element {
  const shown = parseHex(draft.text) ?? value;
  const errorId = `${id}-hex-error`;
  const ids = [draft.invalid ? errorId : null, describedBy].filter(Boolean).join(' ') || undefined;
  return (
    <>
      <HexRow>
        <PreviewSwatch aria-hidden="true" data-preview-swatch style={{ background: shown }} />
        <HexInput
          id={`${id}-hex`}
          aria-label={labels.hex}
          value={draft.text}
          maxLength={PASTED_MAX}
          spellCheck={false}
          autoComplete="off"
          disabled={disabled}
          aria-invalid={draft.invalid || undefined}
          aria-describedby={ids}
          data-invalid={draft.invalid || undefined}
          data-disabled={disabled || undefined}
          onChange={draft.onChange}
          onBlur={draft.onBlur}
          onKeyDown={draft.onKeyDown}
        />
        {action}
      </HexRow>
      {draft.invalid ? <FieldError id={errorId}>{labels.invalidHex}</FieldError> : null}
    </>
  );
}
