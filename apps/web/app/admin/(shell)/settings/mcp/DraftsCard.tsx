'use client';

import type { McpSettings } from '@open-lms/contracts';
import { SectionCard } from '@open-lms/maker-ui';
import { useId, type JSX } from 'react';
import { LABELS, type Preferences } from './preferences';
import { Toggle } from './Toggle';

const DRAFTS =
  'For people who manage courses. Someone still checks and publishes each one. With Creatium connected, they can also spend its tokens, and it puts each lesson at an open link before anyone checks it.';

/** Why assistants cannot be allowed to create drafts here, though they may read. */
function blockedBy({ enabled, serverWrites }: McpSettings): string | null {
  if (!enabled) {
    return 'Turn on assistants first.';
  }
  return serverWrites ? null : 'Not set up on this server. Ask the person who runs it.';
}

/** Off until an admin asks for it: reading and making things are two decisions. */
export function DraftsCard(state: Preferences): JSX.Element | null {
  const reasonId = useId();
  const blocked = blockedBy(state.current);
  // An older API has no such switch.
  return state.current.serverWrites === undefined ? null : (
    <SectionCard
      title={LABELS.write}
      actions={<Toggle state={state} of="write" blocked={blocked !== null} reasonId={reasonId} />}
      description={<span id={reasonId}>{blocked ?? DRAFTS}</span>}
    />
  );
}
