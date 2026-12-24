'use client';

import type { Setup } from '@open-lms/contracts';
import { Button, PageHeader, TextField } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { ListProblem } from '../../../_list/problem';
import { ProblemCard } from '../../../_list/ProblemCard';
import { Card, PageStack } from '../../../_ui/parts';
import { SettingsTabs } from '../../../_ui/settings';
import type { ShellEntry } from '../../../_ui/shell-model';
import { Outcome, type Message } from '../../brand/_screen/Outcome';
import { Below, Fields, Save } from '../ai-coach/_screen/styles';
import { COPY, PROBLEMS } from './copy';
import { useName } from './use-name';

const Header = ({ entry }: { entry: ShellEntry }): JSX.Element => (
  <PageHeader
    title={entry.label}
    description={entry.summary}
    tabs={<SettingsTabs current={entry.key} />}
  />
);

/** The saved name could not be read, so there is nothing safe to change. */
export function GeneralProblem(props: { entry: ShellEntry; problem: ListProblem }): JSX.Element {
  const { entry, problem } = props;
  return (
    <PageStack>
      <Header entry={entry} />
      <ProblemCard rows="company settings" clearHref={entry.path} problem={problem} />
    </PageStack>
  );
}

function messageOf(outcome: ReturnType<typeof useName>['outcome']): Message {
  if (outcome === null || outcome === 'name') {
    return null;
  }
  return outcome === 'saved'
    ? { tone: 'done', text: COPY.saved }
    : { tone: 'failed', text: PROBLEMS[outcome] };
}

export interface GeneralScreenProps {
  entry: ShellEntry;
  organisationId: string;
  setup: Setup;
}

/** What the company is called. */
export function GeneralScreen(props: GeneralScreenProps): JSX.Element {
  const { entry, organisationId, setup } = props;
  const { name, type, busy, outcome, save, changed } = useName(organisationId, setup);
  return (
    <PageStack>
      <Header entry={entry} />
      <Below>
        <Outcome message={messageOf(outcome)} />
        <Card sx={{ padding: '22px 26px' }}>
          <form
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            <Fields>
              <TextField
                label={COPY.name}
                name="name"
                required
                autoComplete="organization"
                hint={COPY.hint}
                error={outcome === 'name' ? <span role="alert">{PROBLEMS.name}</span> : undefined}
                value={name}
                readOnly={busy}
                onChange={({ target }) => type(target.value)}
              />
              <Save>
                <Button type="submit" disabled={!changed} loading={busy} busyLabel={COPY.saving}>
                  {COPY.save}
                </Button>
              </Save>
            </Fields>
          </form>
        </Card>
      </Below>
    </PageStack>
  );
}
