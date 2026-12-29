'use client';

import type { McpSettings } from '@open-lms/contracts';
import { SectionCard } from '@open-lms/maker-ui';
import { useId, type JSX } from 'react';
import { labelOf, type Preferences } from './preferences';
import { Toggle } from './Toggle';

const DRAFTS = 'For people who manage courses. Someone still checks and publishes each one.';
const WITH_EDITS =
  'For people who manage courses. Includes drafts by other people who make courses. Someone still checks and publishes each one. In a published course, a change waits until someone applies it.';

/** Why assistants cannot be allowed to work on drafts here, though they may read. */
function blockedBy({ enabled, serverWrites }: McpSettings): string | null {
  if (!enabled) {
    return 'Turn on assistants first.';
  }
  return serverWrites ? null : 'Not set up on this server. Ask the person who runs it.';
}

/** Off until an admin asks for it: reading and changing things are two decisions. */
export function DraftsCard(state: Preferences): JSX.Element | null {
  const reasonId = useId();
  const blocked = blockedBy(state.current);
  // An older API has no such switch.
  return state.current.serverWrites === undefined ? null : (
    <SectionCard
      title={labelOf('write', state.current)}
      actions={<Toggle state={state} of="write" blocked={blocked !== null} reasonId={reasonId} />}
      description={
        <span id={reasonId}>{blocked ?? (state.current.serverEdits ? WITH_EDITS : DRAFTS)}</span>
      }
    />
  );
}
