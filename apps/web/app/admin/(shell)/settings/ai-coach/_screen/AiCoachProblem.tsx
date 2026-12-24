'use client';

import type { JSX } from 'react';
import type { ListProblem } from '../../../../_list/problem';
import { ProblemCard } from '../../../../_list/ProblemCard';
import { SettingsPageTop, SettingsStack } from '../../../../_ui/settings';
import type { ShellEntry } from '../../../../_ui/shell-model';

/** The saved coach could not be read, so there is nothing safe to change. */
export function AiCoachProblem(props: { entry: ShellEntry; problem: ListProblem }): JSX.Element {
  const { entry, problem } = props;
  return (
    <SettingsStack>
      <SettingsPageTop entry={entry} />
      <ProblemCard rows="AI coach settings" clearHref={entry.path} problem={problem} />
    </SettingsStack>
  );
}
