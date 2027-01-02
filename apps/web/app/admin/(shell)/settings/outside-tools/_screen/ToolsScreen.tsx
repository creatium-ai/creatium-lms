'use client';

import { EmptyState, ExpandIcon } from '@open-lms/maker-ui';
import type { JSX, ReactNode } from 'react';
import { ProblemCard } from '../../../../_list/ProblemCard';
import { Card } from '../../../../_ui/parts';
import { SettingsPageTop, SettingsStack } from '../../../../_ui/settings';
import type { ShellEntry } from '../../../../_ui/shell-model';
import { OFF, ROWS } from '../_copy/screen';
import type { ToolsView } from '../_state/load';
import { ToolsCard } from './ToolsCard';

export interface ToolsScreenProps {
  entry: ShellEntry;
  view: ToolsView;
  canMakeCourse: boolean;
  /** What else is set up between this LMS and others. */
  children?: ReactNode;
}

function Body({ entry, view, canMakeCourse }: ToolsScreenProps): JSX.Element {
  if (view.kind === 'list') {
    return <ToolsCard {...view} canMakeCourse={canMakeCourse} />;
  }
  if (view.kind === 'problem') {
    return <ProblemCard rows={ROWS} clearHref={entry.path} problem={view.problem} />;
  }
  return (
    <Card>
      <EmptyState icon={<ExpandIcon />} {...OFF} />
    </Card>
  );
}

/** Settings > Outside tools: the learning tools outside this LMS that a course can open. */
export function ToolsScreen(props: ToolsScreenProps): JSX.Element {
  const { entry } = props;
  return (
    <SettingsStack>
      <SettingsPageTop entry={entry} />
      <Body {...props} />
      {props.children}
    </SettingsStack>
  );
}
