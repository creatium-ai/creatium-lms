'use client';

import type { CommunitySettings } from '@open-lms/contracts';
import type { JSX } from 'react';
import { ProblemCard } from '../../../_list/ProblemCard';
import type { ListProblem } from '../../../_list/problem';
import { SettingsPageTop, SettingsStack } from '../../../_ui/settings';
import type { ShellEntry } from '../../../_ui/shell-model';
import { OnOff } from './OnOff';

const FACT =
  'Posts and replies for everybody in the company. What people report shows there, for you.';

export type View = { settings: CommunitySettings } | { problem: ListProblem };

/** Settings > Community: on or off. Posts are looked after on the Community page itself. */
export function Screen({ entry, view }: { entry: ShellEntry; view: View }): JSX.Element {
  return (
    <SettingsStack>
      <SettingsPageTop entry={entry} fact={FACT} />
      {'problem' in view ? (
        <ProblemCard rows="Community" clearHref={entry.path} problem={view.problem} />
      ) : (
        <OnOff settings={view.settings} />
      )}
    </SettingsStack>
  );
}
