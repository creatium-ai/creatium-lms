import type { LearnerLayout } from '@open-lms/contracts';
import type { CSSProperties, JSX, ReactNode } from 'react';

/** What `pageText` and the theme's own sheets read. Nothing is set for the standard choices. */
const LARGE = { '--lesson-scale': '1.15' };
const ROOMY = { '--lesson-room': '1.15', '--lesson-gap': '1.5em' };

interface Props {
  /** Missing: the standard one. */
  layout?: LearnerLayout;
  children: ReactNode;
}

/**
 * A company's own background, text size and spacing for everything inside. It has no box, and it
 * is there for the standard ones too: another tree would start a lesson over when they change.
 */
export function LearnerLayoutScope({ layout, children }: Props): JSX.Element {
  const style = {
    display: 'contents',
    ...(layout?.text === 'large' && LARGE),
    ...(layout?.spacing === 'roomy' && ROOMY),
  } as CSSProperties;
  return (
    <div data-ground={layout?.ground === 'plain' ? 'plain' : undefined} style={style}>
      {children}
    </div>
  );
}
