'use client';

import type { McpGroupTools, McpProvider } from '@open-lms/contracts';
import { SectionCard } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { Copyable } from '../_ui/Copyable';
import { askWith, CARD_WORDS } from './connect-card.data';
import { CARD_ASK, CARD_STEPS, LINK_TO_COPY } from './connect-steps.data';
import { ConnectSteps } from './ConnectSteps';
import * as S from './ConnectCard.styles';
import type { ToolGroupsView } from './tool-groups.data';

export interface ConnectCardProps {
  view: ToolGroupsView;
  url: string;
  /** Those that are on here. */
  assistants: readonly McpProvider[];
  /** What they can be asked about. Left out by an older API. */
  groups?: readonly Pick<McpGroupTools, 'id'>[];
  /** One more sentence for the reader, under the steps. */
  note?: string;
}

/** The link that connects an assistant, and what to do with it. */
export function ConnectCard(props: ConnectCardProps): JSX.Element {
  const { view, url, assistants, groups, note } = props;
  const { title, lead } = CARD_WORDS[view];
  // With every group off there is nothing it could answer.
  const canAsk = groups?.length !== 0;
  return (
    <SectionCard title={title(assistants)} description={lead}>
      <S.Body>
        <S.Link>
          <Copyable value={url} copy={LINK_TO_COPY.button} failed={LINK_TO_COPY.failed} />
        </S.Link>
        <ConnectSteps
          steps={canAsk ? [...CARD_STEPS, CARD_ASK] : CARD_STEPS}
          layout="row"
          url={url}
          assistants={assistants}
          example={askWith(groups)}
        />
        {note ? <S.Note>{note}</S.Note> : null}
      </S.Body>
    </SectionCard>
  );
}
