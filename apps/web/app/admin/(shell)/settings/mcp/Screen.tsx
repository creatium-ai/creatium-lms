'use client';
import type { McpSettings } from '@open-lms/contracts';
import { ProblemCard } from '../../../_list/ProblemCard';
import type { ListProblem } from '../../../_list/problem';
import { SettingsPageTop, SettingsStack } from '../../../_ui/settings';
import type { ShellEntry } from '../../../_ui/shell-model';
import { Controls } from './Controls';
import { Guide } from './Guide';

const FACT = 'Learners connect these to their own learning data.';

type View = { settings: McpSettings } | { problem: ListProblem };
export function Screen({ entry, view }: { entry: ShellEntry; view: View }) {
  return (
    <SettingsStack>
      <SettingsPageTop entry={entry} fact={FACT} actions={<Guide />} />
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
