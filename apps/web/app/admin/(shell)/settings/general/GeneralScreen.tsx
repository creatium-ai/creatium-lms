'use client';

import type { Setup } from '@open-lms/contracts';
import { Button, TextField } from '@open-lms/maker-ui';
import type { JSX, ReactNode } from 'react';
import type { ListProblem } from '../../../_list/problem';
import { ProblemCard } from '../../../_list/ProblemCard';
import { Card } from '../../../_ui/parts';
import { SettingsPageTop, SettingsStack } from '../../../_ui/settings';
import type { ShellEntry } from '../../../_ui/shell-model';
import type { SaveProblem } from '../../../setup/actions';
import { Outcome, type Message } from '../../brand/_screen/Outcome';
import { Below, Fields, Save } from '../ai-coach/_screen/styles';
import { COPY, PROBLEMS } from './copy';
import { useName } from './use-name';

/** The saved name could not be read, so there is nothing safe to change. */
export function GeneralProblem(props: { entry: ShellEntry; problem: ListProblem }): JSX.Element {
  const { entry, problem } = props;
  return (
    <SettingsStack>
      <SettingsPageTop entry={entry} />
      <ProblemCard rows="company settings" clearHref={entry.path} problem={problem} />
    </SettingsStack>
  );
}

const failed = (text: string): Message => ({ tone: 'failed', text });

/** Made once: drawing the page again is no new message. */
const MESSAGES: Readonly<Record<Exclude<SaveProblem, 'name'> | 'saved', Message>> = {
  saved: { tone: 'done', text: COPY.saved },
  conflict: failed(PROBLEMS.conflict),
  company_changed: failed(PROBLEMS.company_changed),
  refused: failed(PROBLEMS.refused),
  unreachable: failed(PROBLEMS.unreachable),
  failed: failed(PROBLEMS.failed),
};

/** What is wrong with the name itself is said at its field. */
const messageOf = (outcome: ReturnType<typeof useName>['outcome']): Message =>
  outcome === null || outcome === 'name' ? null : MESSAGES[outcome];

type NameProps = Pick<GeneralScreenProps, 'organisationId' | 'setup'>;

/** What the company is called. */
function NameCard({ organisationId, setup }: NameProps): JSX.Element {
  const { name, type, busy, outcome, save, changed } = useName(organisationId, setup);
  return (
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
              placeholder={COPY.example}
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
  );
}

export interface GeneralScreenProps {
  entry: ShellEntry;
  organisationId: string;
  setup: Setup;
  /** The other settings of the company, each in a card of its own. */
  children?: ReactNode;
}

/** What the company is called, and what else counts for all of it. */
export function GeneralScreen({ entry, children, ...company }: GeneralScreenProps): JSX.Element {
  return (
    <SettingsStack>
      <SettingsPageTop entry={entry} />
      <NameCard {...company} />
      {children}
    </SettingsStack>
  );
}
