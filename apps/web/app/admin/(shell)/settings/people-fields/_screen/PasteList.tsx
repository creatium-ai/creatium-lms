import { TextArea } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { TouchButton } from '../../../../_ui/TouchButton';
import { PASTE } from '../_copy/form';
import { Buttons, Group } from './styles';

export interface PasteListProps {
  onPaste: (text: string) => void;
  onClose: () => void;
}

/** Many choices at once, as they come from a spreadsheet or a mail. */
export function PasteList({ onPaste, onClose }: PasteListProps): JSX.Element {
  const [text, setText] = useState('');
  return (
    <Group>
      <TextArea
        label={PASTE.label}
        rows={5}
        value={text}
        autoFocus
        onChange={(event) => setText(event.target.value)}
      />
      <Buttons>
        <TouchButton
          variant="secondary"
          disabled={text.trim() === ''}
          onClick={() => {
            onPaste(text);
            onClose();
          }}
        >
          {PASTE.add}
        </TouchButton>
        <TouchButton variant="tertiary" onClick={onClose}>
          {PASTE.close}
        </TouchButton>
      </Buttons>
    </Group>
  );
}
