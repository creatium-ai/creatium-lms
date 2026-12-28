'use client';

import { styled } from '@mui/material/styles';
import { Button, EmptyState } from '@open-lms/maker-ui';
import { useRef, useState, type JSX, type ReactNode } from 'react';
import { ProblemCard } from '../../../../_list/ProblemCard';
import type { ListProblem } from '../../../../_list/problem';
import { AdminIcon } from '../../../../_ui/AdminIcon';
import { Card } from '../../../../_ui/parts';
import { SettingsPageTop, SettingsStack } from '../../../../_ui/settings';
import type { ShellEntry } from '../../../../_ui/shell-model';
import { turnOnReadyMadeAction } from '../_actions/actions';
import { addedText } from './copy';
import { Remove } from './Remove';
import { SetUp } from './SetUp';
import { SourceList } from './SourceList';
import type { Source } from './sources';
import { useCardFocus } from './useCardFocus';
import { useChange } from './useChange';

export type ConnectorsView =
  | { kind: 'ready'; sources: readonly Source[] }
  /** This install has connectors turned off. */
  | { kind: 'off' }
  | { kind: 'problem'; problem: ListProblem };

type Asking = { what: 'set_up' | 'remove'; source: Source } | null;

// Takes no room while empty, but stays there, so a screen reader hears the first message.
const News = styled('p')(({ theme }) => ({
  ...theme.typography.bodyM,
  margin: 0,
  '&:empty': { position: 'absolute' },
  '&:focus': { outline: 'none' },
}));

const FACT = 'Learners only see the apps you connect here. All of them only read.';

const EMPTY = {
  none: {
    title: 'No apps yet',
    body: 'Signing in needs a return address on the server first. The connectors guide in the docs has the steps.',
  },
  off: {
    title: 'Connectors are off on this server',
    body: 'Whoever runs the server turns them on first. The connectors guide in the docs has the steps.',
  },
} as const;

interface PartProps {
  entry: ShellEntry;
}

const Empty = ({ entry, why }: PartProps & { why: keyof typeof EMPTY }): JSX.Element => (
  <Card>
    <EmptyState icon={<AdminIcon name={entry.icon} />} {...EMPTY[why]} />
  </Card>
);

interface PageProps extends PartProps {
  children: ReactNode;
}

const Page = ({ entry, children }: PageProps): JSX.Element => (
  <SettingsStack>
    <SettingsPageTop entry={entry} fact={FACT} />
    {children}
  </SettingsStack>
);

/** Which dialog is open, what the last one did, and where focus goes when it closes. */
function useAsking() {
  const [asking, setAsking] = useState<Asking>(null);
  const [news, setNews] = useState('');
  const newsLine = useRef<HTMLParagraphElement>(null);
  // Set when the button that opened the dialog is gone by the time it closes.
  const back = useRef<HTMLElement | null>(null);
  const ask = (next: Asking): void => {
    back.current = null;
    setNews('');
    setAsking(next);
  };
  const say = (message: string): void => {
    setNews(message);
    if (message !== '') {
      newsLine.current?.focus();
    }
  };
  const close = (): void => setAsking(null);
  const done = (message: string): void => {
    back.current = newsLine.current;
    setNews(message);
    close();
  };
  return { asking, news, newsLine, back, ask, say, close, done };
}

/** Turns one on with the server's ready-made app. */
function useTurnOn(say: (message: string) => void) {
  const [source, setSource] = useState<Source | null>(null);
  const { busy, problem, run } = useChange(() => undefined);
  const turnOn = (next: Source): void => {
    if (busy) {
      return;
    }
    setSource(next);
    say('');
    void run(async () => {
      const result = await turnOnReadyMadeAction(next.id, next.savedAt);
      if (result.kind === 'done') {
        say(addedText(next));
      }
      return result;
    });
  };
  const id = source?.id ?? null;
  const notTurnedOn = problem === null || id === null ? null : { id, problem };
  return { turningOn: busy ? id : null, notTurnedOn, turnOn };
}

function Dialogs({ asking, back, close, done }: ReturnType<typeof useAsking>): JSX.Element | null {
  if (asking === null) {
    return null;
  }
  const Question = asking.what === 'set_up' ? SetUp : Remove;
  return <Question source={asking.source} returnFocus={back} onDone={done} onClose={close} />;
}

function Sources({ entry, sources }: PartProps & { sources: readonly Source[] }): JSX.Element {
  const state = useAsking();
  const { news, newsLine, ask, say, asking } = state;
  useCardFocus(sources, asking?.source ?? null);
  const { turningOn, notTurnedOn, turnOn } = useTurnOn(say);
  const [ownApps, setOwnApps] = useState(false);
  return (
    <Page entry={entry}>
      <News ref={newsLine} role="status" tabIndex={-1}>
        {news}
      </News>
      {sources.length === 0 ? (
        <Empty entry={entry} why="none" />
      ) : (
        <SourceList
          sources={sources}
          ownApps={ownApps}
          turningOn={turningOn}
          notTurnedOn={notTurnedOn}
          onTurnOn={turnOn}
          onSetUp={(source) => ask({ what: 'set_up', source })}
          onRemove={(source) => ask({ what: 'remove', source })}
        />
      )}
      {sources.some(({ readyMade }) => readyMade) ? (
        <div>
          <Button variant="tertiary" edge="start" onClick={() => setOwnApps(!ownApps)}>
            {ownApps ? 'Use the ready-made apps' : 'Use your own apps'}
          </Button>
        </div>
      ) : null}
      <Dialogs {...state} />
    </Page>
  );
}

/** The connectors learners may use: one card for each app this install has. */
export function ConnectorsScreen({ entry, view }: PartProps & { view: ConnectorsView }) {
  if (view.kind === 'ready') {
    return <Sources entry={entry} sources={view.sources} />;
  }
  return (
    <Page entry={entry}>
      {view.kind === 'problem' ? (
        <ProblemCard problem={view.problem} rows="connectors" clearHref={entry.path} />
      ) : (
        <Empty entry={entry} why={view.kind} />
      )}
    </Page>
  );
}
