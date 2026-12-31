'use client';

import { MAX_TITLE_LENGTH } from '@open-lms/contracts';
import { TextField } from '@open-lms/maker-ui';
import { useEffect, useRef, useState, type JSX } from 'react';
import { oneLine, type DraftItem } from '../draft';
import { ADD_COPY as C } from './add-copy';

export interface UploadedNameProps {
  item: DraftItem;
  onRename: (item: DraftItem) => void;
}

/** A video is in the course under the name of its file. Here it gets one for learners. */
export function UploadedName({ item, onRename }: UploadedNameProps): JSX.Element {
  const [title, setTitle] = useState(item.title);
  const keep = () => {
    const name = oneLine(title);
    if (name !== '' && name !== item.title) {
      onRename({ ...item, title: name });
    }
  };
  const latest = useRef(keep);
  useEffect(() => {
    latest.current = keep;
  });
  // Escape closes the dialog with the cursor still in here.
  useEffect(() => () => latest.current(), []);
  return (
    <TextField
      label={C.name}
      maxLength={MAX_TITLE_LENGTH}
      value={title}
      onChange={(event) => setTitle(event.target.value)}
      onBlur={keep}
    />
  );
}
