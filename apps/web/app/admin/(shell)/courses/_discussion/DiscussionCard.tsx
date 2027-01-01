'use client';

import type { CommunitySettings } from '@open-lms/contracts';
import { Switch } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { discussionPath } from '../../../../(learner)/_ui/routes';
import { useFreshAfterLeaving } from '../../../../_ui/useFreshAfterLeaving';
import { RetryButton } from '../../../_ui/StateActions';
import { CardTitle, EditDetails, Head, PanelCard } from '../_course/panel-styles';
import { type Saved, turnDiscussion } from './actions';

const TITLE = 'Discussion';
const WHY = {
  conflict: 'Somebody else changed this. Reload the page to see it as it is now.',
  failed: 'We could not confirm the change. Reload the page to see it as it is now.',
};

function useTurn(courseId: string, { enabled, version }: CommunitySettings) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const markStale = useFreshAfterLeaving();
  const turn = async (): Promise<void> => {
    setBusy(true);
    const change = { enabled: !enabled, version };
    const saved = await turnDiscussion(courseId, change).catch((): Saved => 'failed');
    setBusy(false);
    setError(saved === 'saved' ? null : WHY[saved]);
    markStale();
  };
  return { busy, error, turn: () => void turn() };
}

interface CardProps {
  courseId: string;
  settings: CommunitySettings;
}

function Setting({ courseId, settings }: CardProps): JSX.Element {
  const { busy, error, turn } = useTurn(courseId, settings);
  return (
    <PanelCard role="group" aria-label={TITLE}>
      <Head>
        <CardTitle>{TITLE}</CardTitle>
        {settings.enabled ? <EditDetails href={discussionPath(courseId)}>Open</EditDetails> : null}
      </Head>
      <Switch
        label="Let people in this course write to each other"
        description="Only its learners, and those who can change courses, see what is written. Turned off, it is kept."
        checked={settings.enabled}
        disabled={busy || error !== null}
        onChange={turn}
      />
      {error === null ? null : <p role="alert">{error}</p>}
    </PanelCard>
  );
}

/** Whether a course has its own space in Community. Null: that could not be read. */
export function DiscussionCard({
  courseId,
  settings,
}: Omit<CardProps, 'settings'> & { settings: CommunitySettings | null }): JSX.Element {
  return settings ? (
    <Setting courseId={courseId} settings={settings} />
  ) : (
    <PanelCard>
      <Head>
        <CardTitle>{TITLE}</CardTitle>
      </Head>
      <p role="alert">We could not load this setting.</p>
      <RetryButton statusAlign="start" />
    </PanelCard>
  );
}
