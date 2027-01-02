'use client';

import { useEffect, useState } from 'react';
import { readSources, type CloudSource } from './cloud-api';

/** Where a file can be copied from. Nothing while that is not known: a computer always works. */
export function useCloudSources(): CloudSource[] {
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
  }, []);
  return sources;
}
