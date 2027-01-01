'use client';

import { useEffect, useState } from 'react';
import { LESSON_CLOUD, type CloudApi, type CloudSource } from './cloud-api';

/** Where a file can be copied from. Nothing while that is not known: a computer always works. */
export function useCloudSources({ readSources }: CloudApi = LESSON_CLOUD): CloudSource[] {
  const [sources, setSources] = useState<CloudSource[]>([]);
  useEffect(() => {
    let isHere = true;
    void readSources().then((answer) => {
      if (isHere && answer.ok) {
        setSources(answer.data.items);
      }
    });
    return () => {
      isHere = false;
    };
  }, [readSources]);
  return sources;
}
