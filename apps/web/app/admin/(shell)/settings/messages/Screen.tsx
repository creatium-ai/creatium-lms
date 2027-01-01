'use client';

import type { MessageReport, MessageSettings } from '@open-lms/contracts';
import type { JSX } from 'react';
import { ProblemCard } from '../../../_list/ProblemCard';
import type { ListProblem } from '../../../_list/problem';
import { SettingsPageTop, SettingsStack } from '../../../_ui/settings';
import type { ShellEntry } from '../../../_ui/shell-model';
import { OnOff } from './OnOff';
import { Reports } from './Reports';

const FACT = 'Admins see only what somebody reports. Everything else stays between two people.';

export type View =
  { settings: MessageSettings; reports: readonly MessageReport[] } | { problem: ListProblem };

/** Settings > Messages: the switch, and what people reported. */
export function Screen({ entry, view }: { entry: ShellEntry; view: View }): JSX.Element {
  return (
    <SettingsStack>
      <SettingsPageTop entry={entry} fact={FACT} />
      {'problem' in view ? (
        <ProblemCard rows="Messages" clearHref={entry.path} problem={view.problem} />
      ) : (
        <>
          <OnOff settings={view.settings} />
          <Reports reports={view.reports} enabled={view.settings.enabled} />
        </>
      )}
    </SettingsStack>
  );
}
