'use client';

import type { PictureBody } from '@open-lms/contracts';
import { useState } from 'react';

/**
 * The picture the person uploaded. It counts while no photo of ours is chosen, and a photo chosen
 * after it leaves it there to go back to.
 */
export function useUpload(coverPhoto: string) {
  const [held, hold] = useState<PictureBody | 'lost' | null>(null);
  const upload = held === 'lost' ? null : held;
  const isPictureLost = held === 'lost' && coverPhoto === '';
  const picture = coverPhoto === '' ? upload : null;
  return {
    upload,
    /** The one to send. Null: a photo of ours, or the default. */
    picture,
    /** One was chosen before the page was reloaded, and is not there any more. */
    isPictureLost,
    hasOwnPicture: picture !== null || isPictureLost,
    setNoUpload: (isLost: boolean) => hold(isLost ? 'lost' : null),
    hold,
  };
}
