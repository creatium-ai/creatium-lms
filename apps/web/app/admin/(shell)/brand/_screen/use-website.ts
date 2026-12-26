'use client';

import { useRef, useState } from 'react';
import type { WebsiteBrandAnswer, WebsitePictures } from '@open-lms/contracts';
import { suggestBrand, suggestPictures } from './website';

type Search<T> =
  | { kind: 'idle' | 'loading' | 'invalid' | 'busy' | 'refused' | 'signed_out' | 'failed' }
  | { kind: 'ready'; value: T };

function useSuggestion<T>(request: (input: { address: string }) => Promise<Search<T>>) {
  const [result, setResult] = useState<Search<T>>({ kind: 'idle' });
  const generation = useRef(0);
  const clear = () => {
    generation.current += 1;
    setResult({ kind: 'idle' });
  };
  const find = async (address: string) => {
    const started = ++generation.current;
    setResult({ kind: 'loading' });
    const answer = await request({ address }).catch(() => ({ kind: 'failed' }) as const);
    if (generation.current === started) {
      setResult(answer);
    }
  };
  return { result, clear, find };
}

/** An edited address retires both the preview and any requests still in flight. */
export function useWebsite() {
  const [address, setAddress] = useState('');
  const look = useSuggestion<WebsiteBrandAnswer>(suggestBrand);
  const pictures = useSuggestion<WebsitePictures>(suggestPictures);
  function edit(value: string) {
    setAddress(value);
    look.clear();
    pictures.clear();
  }
  return {
    address,
    edit,
    look: look.result,
    pictures: pictures.result,
    findLook: () => look.find(address),
    findPictures: () => pictures.find(address),
  };
}
