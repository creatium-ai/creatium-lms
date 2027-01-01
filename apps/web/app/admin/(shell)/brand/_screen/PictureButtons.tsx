'use client';

import { Button } from '@open-lms/maker-ui';
import {
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type JSX,
  type ReactNode,
} from 'react';

const ACCEPT = 'image/svg+xml,image/png,image/jpeg,image/webp';

interface ChooseProps {
  label: string;
  /** Which picture, for a screen reader, where several buttons say the same. */
  of?: string;
  disabled?: boolean;
  /** The kinds of files to offer, where not every picture will do. */
  accept?: string;
  /** Another button in place of the usual one. */
  render?: (choose: () => void, reading: boolean) => ReactNode;
  onFile: (file: File) => Promise<void>;
}

/** Hands on the file that was chosen, and says while it is being read. */
function useChosen(onFile: ChooseProps['onFile']) {
  const [reading, setReading] = useState(false);
  const chosen = async ({ target }: ChangeEvent<HTMLInputElement>) => {
    const file = target.files?.[0];
    // Emptied, so choosing the same file again is still a change.
    target.value = '';
    if (file) {
      setReading(true);
      await onFile(file);
      setReading(false);
    }
  };
  return { reading, chosen };
}

/** Opens the browser's own file window. */
export function ChooseButton({
  label,
  of,
  disabled,
  accept = ACCEPT,
  render,
  onFile,
}: ChooseProps): JSX.Element {
  const input = useRef<HTMLInputElement>(null);
  const { reading, chosen } = useChosen(onFile);
  const name = of === undefined ? label : `${label} ${of}`;
  const choose = () => input.current?.click();
  return (
    <>
      <input
        ref={input}
        type="file"
        accept={accept}
        aria-label={name}
        hidden
        onChange={(event) => void chosen(event)}
      />
      {render ? (
        render(choose, reading)
      ) : (
        <Button
          variant="secondary"
          loading={reading}
          disabled={disabled}
          aria-label={name}
          onClick={choose}
        >
          {label}
        </Button>
      )}
    </>
  );
}

/** What an area needs to take a file dropped on it. */
export function useDrop(onFile: (file: File) => Promise<void>) {
  const [over, setOver] = useState(false);
  return {
    'data-over': over,
    onDragOver: (event: DragEvent) => {
      event.preventDefault();
      setOver(true);
    },
    onDragLeave: () => setOver(false),
    onDrop: (event: DragEvent) => {
      event.preventDefault();
      setOver(false);
      const file = event.dataTransfer.files[0];
      if (file) {
        void onFile(file);
      }
    },
  };
}
