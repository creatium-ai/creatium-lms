'use client';

import { useState } from 'react';
import { FILE_COPY as C } from '../_copy/course-file';
import { PACKAGE_COPY } from '../_package/package-copy';
import { useUpload } from '../_package/useUpload';
import { runCheck, type FileReady } from './check';
import { fileKeys } from './keys';
import { runCourseFile, type FileDone } from './run';
import { checkCourseFile, sendCourseFile } from './send';

const CHECK_WORDS = {
  checking: C.looking,
  leaving: { ...C.leaving, checking: C.stopLooking },
};
const MAKE_WORDS = { checking: C.checking, leaving: C.leaving };

/** A file is looked into first. The same file is sent again for a draft, once someone asks. */
export function useCourseFile() {
  const [keys] = useState(fileKeys);
  const [isMaking, setMaking] = useState(false);
  const check = useUpload<FileReady>((run) => runCheck({ ...run, send: checkCourseFile, keys }), {
    ...PACKAGE_COPY,
    next: C.next,
  });
  const make = useUpload<FileDone>((run) => runCourseFile({ ...run, send: sendCourseFile, keys }));
  return {
    ...(isMaking ? make : check),
    words: isMaking ? MAKE_WORDS : CHECK_WORDS,
    choose: (file: File) => {
      setMaking(false);
      check.choose(file);
    },
    makeOf: (file: File) => {
      setMaking(true);
      make.choose(file);
    },
  };
}
