import type { JSX } from 'react';
import { Panel } from '../Panel';
import { ItemShape } from '../parts';

export const ItemLoading = (): JSX.Element => (
  <Panel>
    <ItemShape />
  </Panel>
);
