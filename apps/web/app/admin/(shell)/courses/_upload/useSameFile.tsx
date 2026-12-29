'use client';

import type { VideoUpload } from '@open-lms/contracts';
import { useRef, type JSX } from 'react';
import { ACCEPT } from './Choosing';
import type { UploadDesk } from './desk';

/** Asks for the file of an open upload again: a browser cannot keep it from one visit to the next. */
export function useSameFile(desk: UploadDesk): {
  ask: (upload: VideoUpload) => void;
  input: JSX.Element;
} {
  const picker = useRef<HTMLInputElement>(null);
  const asked = useRef<VideoUpload | null>(null);
  const ask = (upload: VideoUpload) => {
    asked.current = upload;
    picker.current?.click();
  };
  const input = (
    <input
      ref={picker}
      type="file"
      accept={ACCEPT}
      hidden
      onChange={({ target }) => {
        const file = target.files?.[0];
        // So that the same file is heard of again after a refusal.
        target.value = '';
        if (file && asked.current) {
          void desk.choose(file, asked.current);
        }
      }}
    />
  );
  return { ask, input };
}
