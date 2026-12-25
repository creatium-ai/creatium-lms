'use client';

import type { PictureBody } from '@open-lms/contracts';
import { useState } from 'react';
import type { BrandView, PictureKind } from '../../_api/brand';
import { changePictureAction } from '../(shell)/brand/_screen/actions';
import type { BrandResult } from '../(shell)/brand/_screen/change';
import { COPY, wordsFor } from '../(shell)/brand/_screen/copy';
import { shrinkFor } from '../(shell)/brand/_screen/shrink';
import { whyNot } from '../(shell)/brand/_screen/why-not';

const LOST: BrandResult = { kind: 'unreachable' };

/** Saves a picture as soon as it is chosen, where there is no Publish button to wait for. */
export function useSavePicture(kind: PictureKind, onSaved: (brand: BrandView) => void) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const send = async (body: PictureBody) => {
    const result = await changePictureAction(kind, body).catch(() => LOST);
    if (result.kind === 'done') {
      onSaved(result.brand);
    } else {
      setProblem(wordsFor(result));
    }
  };
  const save = async (file: File) => {
    if (busy) {
      return;
    }
    setBusy(true);
    setProblem(null);
    const body = await shrinkFor(kind, file);
    if (body) {
      await send(body);
    } else {
      setProblem(COPY[await whyNot(file)]);
    }
    setBusy(false);
  };
  return { busy, problem, save };
}
