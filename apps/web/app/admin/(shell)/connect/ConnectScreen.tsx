'use client';

import { ChevronLeftIcon, EmptyState, PageHeader } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { namesOf } from '../../../_mcp/assistants.data';
import { ConnectCard } from '../../../_mcp/ConnectCard';
import type { ConnectOffer } from '../../../_mcp/offer';
import { ownToolsTitle } from '../../../_mcp/tool-groups.data';
import { ToolGroups } from '../../../_mcp/ToolGroups';
import { ProblemCard } from '../../_list/ProblemCard';
import type { ListProblem } from '../../_list/problem';
import { ADMIN_HOME } from '../../_menu/menu';
import { AdminIcon } from '../../_ui/AdminIcon';
import { Card, Fact } from '../../_ui/parts';
import { SettingsStack } from '../../_ui/settings';
import { Back } from '../../_ui/settings-styles';
import type { ShellEntry } from '../../_ui/shell-model';
import { CONNECT } from './copy';

/** `note`: one more sentence for the reader, under the steps. */
type View = { offer: ConnectOffer | null; note?: string } | { problem: ListProblem };

export interface ConnectScreenProps {
  entry: ShellEntry;
  view: View;
}

function Offer({ offer, note }: { offer: ConnectOffer; note?: string }): JSX.Element {
  return (
    <>
      <ConnectCard view="own" {...offer} note={note} />
      {offer.groups ? (
        <ToolGroups
          view="own"
          groups={offer.groups}
          title={ownToolsTitle(namesOf(offer.assistants, 'and'))}
        />
      ) : null}
    </>
  );
}

function Content({ entry, view }: ConnectScreenProps): JSX.Element {
  if ('problem' in view) {
    return <ProblemCard rows={CONNECT.rows} clearHref={entry.path} problem={view.problem} />;
  }
  return view.offer ? (
    <Offer offer={view.offer} note={view.note} />
  ) : (
    <Card>
      <EmptyState icon={<AdminIcon name={entry.icon} />} title={CONNECT.none} />
    </Card>
  );
}

/** Where a person who sets up nothing here connects an assistant of their own. */
export function ConnectScreen(props: ConnectScreenProps): JSX.Element {
  const { entry, view } = props;
  const offer = 'offer' in view ? view.offer : null;
  return (
    <SettingsStack>
      <PageHeader
        breadcrumbs={
          <Back href={ADMIN_HOME}>
            <ChevronLeftIcon size={18} />
            {CONNECT.back}
          </Back>
        }
        title={offer ? namesOf(offer.assistants, 'and') : entry.label}
        description={offer ? <Fact>{CONNECT.lead(offer.assistants)}</Fact> : undefined}
      />
      <Content {...props} />
    </SettingsStack>
  );
}
