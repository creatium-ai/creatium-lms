'use client';

import { Notice } from '@open-lms/maker-ui';
import { useContext, type JSX } from 'react';
import type { ToolChoice } from '../_tool/load';
import { noResultFrom } from '../_tool/tool-copy';
import { LessonsInOrder } from './lessons-in-order';

/** Where lessons open in order, a tool that never sent a result may never open the next one. */
export function NoResultYet({ tool }: { tool: ToolChoice | undefined }): JSX.Element {
  const isTold = useContext(LessonsInOrder) === true && tool?.hasResults === false;
  // Always there, so that a screen reader hears it when another tool is chosen.
  return <div role="status">{isTold ? <Notice tone="info">{noResultFrom()}</Notice> : null}</div>;
}
