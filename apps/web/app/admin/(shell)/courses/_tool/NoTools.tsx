'use client';

import { Button, EmptyState, Notice } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { ActionLink, VisuallyHidden } from '../../../_ui/parts';
import { Note } from '../_library/add-styles';
import { KindIcon } from '../_outline/KindIcon';
import type { LessonTools, ToolChoicesView } from './load';
import { TOOL_COPY as C } from './tool-copy';
import { ToolsOff } from './ToolsOff';

export interface NoToolsProps {
  /** Null while the list is on its way. */
  view: Exclude<LessonTools, Extract<ToolChoicesView, { kind: 'list' }>> | null;
  onRetry: () => void;
}

/** Stands where the tools would be: they are on their way, could not be read, there are none, or they are off. */
export function NoTools({ view, onRetry }: NoToolsProps): JSX.Element {
  if (view === null) {
    return <Note role="status">{C.loading}</Note>;
  }
  if (view.kind === 'problem') {
    return (
      <Notice
        tone="warning"
        role="alert"
        action={
          <Button size="sm" variant="secondary" onClick={onRetry}>
            {C.retry}
          </Button>
        }
      >
        {C.noList}
      </Notice>
    );
  }
  if (view.kind === 'off') {
    return <ToolsOff />;
  }
  const { settings } = view;
  return (
    <EmptyState
      icon={<KindIcon kind="lti" />}
      title={settings === null ? C.askAdmin : C.noneYet}
      // In a tab of its own: what was changed here is not saved yet.
      action={
        settings === null ? undefined : (
          <ActionLink href={settings} target="_blank">
            {C.toSettings}
            <VisuallyHidden> (opens in a new tab)</VisuallyHidden>
          </ActionLink>
        )
      }
    />
  );
}
