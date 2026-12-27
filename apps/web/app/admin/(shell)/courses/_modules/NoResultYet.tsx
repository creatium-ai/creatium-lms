'use client';

import { useContext, type JSX } from 'react';
import type { ToolChoice } from '../_tool/load';
import { NoResultNote } from '../_tool/NoResultNote';
import { noResultFrom } from '../_tool/tool-copy';
import { LessonsInOrder } from './lessons-in-order';

/** Where lessons open in order, a tool that never sent a result may never open the next one. */
export function NoResultYet({ tool }: { tool: ToolChoice | undefined }): JSX.Element {
  const isTold = useContext(LessonsInOrder) === true && tool?.hasResults === false;
  return <NoResultNote text={isTold ? noResultFrom() : null} />;
}
