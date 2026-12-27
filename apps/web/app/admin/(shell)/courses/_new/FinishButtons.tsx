'use client';

import { Button, type ButtonProps } from '@open-lms/maker-ui';
import type { JSX, ReactNode } from 'react';
import type { MainStep } from '../_course/model';
import * as F from './frame-styles';
import { NEW_COPY as C } from './new-copy';

type Press = Pick<ButtonProps, 'loading' | 'disabled' | 'onClick'>;

export interface FinishButtonsProps extends Readonly<Record<MainStep, Press>> {
  /** The one that stands out. */
  main: MainStep;
}

const MAIN_WORDS = { publish: C.publish, content: C.addContent } as const;

/** A button's words, and shorter ones for where two share a phone's width. */
const words = ({ full, short }: { full: string; short: string }): ReactNode => (
  <>
    <F.Full>{full}</F.Full>
    <F.Short>{short}</F.Short>
  </>
);

/** What the last step of making a course ends with: leaving it a draft, or what its state asks for. */
export function FinishButtons({ main, draft, ...others }: FinishButtonsProps): JSX.Element {
  return (
    <>
      <Button size="lg" variant={main === 'draft' ? 'primary' : 'secondary'} {...draft}>
        {words(C.draft)}
      </Button>
      {main === 'draft' ? null : (
        <Button size="lg" {...others[main]}>
          {MAIN_WORDS[main]}
        </Button>
      )}
    </>
  );
}
