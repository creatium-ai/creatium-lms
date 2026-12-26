'use client';
import type { McpSettings } from '@open-lms/contracts';
import { ProblemCard } from '../../../_list/ProblemCard';
import type { ListProblem } from '../../../_list/problem';
import { SettingsPageTop, SettingsStack } from '../../../_ui/settings';
import type { ShellEntry } from '../../../_ui/shell-model';
import { Controls } from './Controls';
import { Guide } from './Guide';

const FACT = 'People connect these to what they may see and do here.';

type View = { settings: McpSettings } | { problem: ListProblem };
export function Screen({ entry, view }: { entry: ShellEntry; view: View }) {
  const groups = 'settings' in view ? view.settings.groups : undefined;
  return (
    <SettingsStack>
      <SettingsPageTop entry={entry} fact={FACT} actions={<Guide groups={groups} />} />
      {'settings' in view ? (
        <Controls key={JSON.stringify(view.settings)} settings={view.settings} />
      ) : (
        <ProblemCard
          rows="Claude and ChatGPT settings"
          clearHref={entry.path}
          problem={view.problem}
        />
      )}
    </SettingsStack>
  );
}
