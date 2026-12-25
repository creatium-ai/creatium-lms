'use client';

import type { PictureBody } from '@open-lms/contracts';
import { useState } from 'react';
import { useReading } from '../_cover/useReading';

/**
 * The picture the person uploaded. It counts while no photo of ours is chosen, and a photo chosen
 * after it leaves it there to go back to.
 */
export function useUpload(coverPhoto: string, onChosen: () => void) {
  const [held, hold] = useState<PictureBody | 'lost' | null>(null);
  const upload = held === 'lost' ? null : held;
  const isPictureLost = held === 'lost' && coverPhoto === '';
  const picture = coverPhoto === '' ? upload : null;
  const reading = useReading((ready) => {
    hold(ready);
    onChosen();
  });
  return {
    upload,
    /** The one to send. Null: a photo of ours, or the default. */
    picture,
    /** One was chosen before the page was reloaded, and is not there any more. */
    isPictureLost,
    hasOwnPicture: picture !== null || isPictureLost || reading.isReading,
    /** Their file while it is made smaller. The last step waits for it. */
    reading,
    setNoUpload: (isLost: boolean) => {
      reading.drop();
      hold(isLost ? 'lost' : null);
    },
  };
}
