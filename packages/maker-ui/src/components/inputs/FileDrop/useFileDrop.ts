import { useRef, useState } from 'react';
import type { DragEvent } from 'react';
import { useControllableState } from '../../internal';
import { checkFile, defaultFileMessages } from './fileRules';
import type { FileDropProps } from './FileDrop.types';

type Options = Pick<
  FileDropProps,
  | 'value'
  | 'defaultValue'
  | 'onChange'
  | 'onReject'
  | 'accept'
  | 'maxBytes'
  | 'messages'
  | 'disabled'
>;

function useDragState(disabled: boolean, onFiles: (files: FileList | null) => void) {
  const [over, setOver] = useState(false);
  const enter = (event: DragEvent<HTMLElement>): void => {
    event.preventDefault();
    if (!disabled) {
      setOver(true);
    }
  };
  return {
    over,
    handlers: {
      onDragEnter: enter,
      onDragOver: enter,
      onDragLeave: () => setOver(false),
      onDrop: (event: DragEvent<HTMLElement>) => {
        event.preventDefault();
        setOver(false);
        onFiles(event.dataTransfer?.files ?? null);
      },
    },
  };
}

/** Selected file, inline problem, drag state and picker access for a FileDrop. */
export function useFileDrop({
  value,
  defaultValue = null,
  onChange,
  onReject,
  disabled = false,
  messages,
  ...rules
}: Options) {
  const [file, setFile] = useControllableState<File | null>({ value, defaultValue, onChange });
  const [problem, setProblem] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const limits = { ...rules, messages: { ...defaultFileMessages, ...messages } };

  const take = (files: FileList | null): void => {
    const next = files?.[0];
    if (disabled || !next) {
      return;
    }
    const rejected = checkFile(next, limits);
    setProblem(rejected);
    if (rejected) {
      onReject?.();
    } else {
      setFile(next);
    }
  };
  const drag = useDragState(disabled, take);
  const open = (): void => {
    if (!disabled) {
      picker.current?.click();
    }
  };
  const clear = (): void => {
    setProblem(null);
    setFile(null);
  };
  return { file, problem, picker, open, take, clear, over: drag.over, zone: drag.handlers };
}
