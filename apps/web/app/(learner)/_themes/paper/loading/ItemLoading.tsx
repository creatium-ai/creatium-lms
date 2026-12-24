import type { JSX } from 'react';
import { Panel } from '../Panel';
import { LessonShape } from '../parts';

export const ItemLoading = (): JSX.Element => (
  <Panel>
    <LessonShape />
  </Panel>
);
