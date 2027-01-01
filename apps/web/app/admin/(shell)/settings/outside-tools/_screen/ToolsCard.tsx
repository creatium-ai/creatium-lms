'use client';

import { Button, EmptyState, ExpandIcon, Notice, SectionCard } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { AddButton } from '../../sign-in/_screen/AddButton';
import { ChangeNotice } from '../../sign-in/_screen/ChangeNotice';
import { Stack } from '../../sign-in/_screen/styles';
import { useAsk, type Ask } from '../../sign-in/_screen/useAsk';
import { useChanges, type Changes } from '../../sign-in/_screen/useChanges';
import { AddonDialog } from '../_addon/AddonDialog';
import { OPEN } from '../_addon/copy';
import { PauseDialog } from '../_addon/PauseDialog';
import { notListed } from '../_addon/stop-copy';
import * as C from '../_copy/screen';
import type { ToolsView } from '../_state/load';
import type { OutsideTool } from '../_state/tool';
import { AddressesDialog } from './Addresses';
import { RemoveTool } from './RemoveTool';
import { TestDialog } from './TestDialog';
import { ToolFormDialog } from './ToolFormDialog';
import { ToolList, type RowAsk } from './ToolList';

type Asked =
  { kind: 'add'; tool: null } | { kind: 'addon'; tool: null } | { kind: RowAsk; tool: OutsideTool };
type ListView = Extract<ToolsView, { kind: 'list' }>;

type DialogsProps = Pick<ListView, 'sharesPersonData'> & { ask: Ask<Asked>; changes: Changes };

/** The one dialog that was asked for. It is made new each time, so nothing is left in it. */
function Dialogs({ ask, changes, sharesPersonData }: DialogsProps): JSX.Element | null {
  const { asked, open, close } = ask;
  if (asked === null) {
    return null;
  }
  const { kind, tool } = asked;
  if (kind === 'addon' || kind === 'update') {
    return <AddonDialog open={open} tool={tool} changes={changes} onClose={close} />;
  }
  if (kind === 'add' || kind === 'edit') {
    const form = { open, changes, sharesPersonData, onClose: close };
    return <ToolFormDialog {...form} tool={tool} />;
  }
  if (kind === 'addresses') {
    return <AddressesDialog open={open} tool={tool} onClose={close} />;
  }
  if (kind === 'pause' || kind === 'resume') {
    const asks = { open, tool, changes, onClose: close };
    return <PauseDialog {...asks} isPause={kind === 'pause'} />;
  }
  const About = kind === 'test' ? TestDialog : RemoveTool;
  return <About open={open} tool={tool} changes={changes} onClose={close} />;
}

/** By hand, or from a file where the server takes add-ons. */
function AddButtons({ ask, takesAddons }: { ask: Ask<Asked>; takesAddons?: true }): JSX.Element {
  return (
    <>
      {takesAddons ? (
        <Button variant="secondary" onClick={() => ask.ask({ kind: 'addon', tool: null })}>
          {OPEN}
        </Button>
      ) : null}
      <AddButton label={C.ADD} onClick={() => ask.ask({ kind: 'add', tool: null })} />
    </>
  );
}

export type ToolsCardProps = ListView & { canMakeCourse: boolean };

/** The outside tools, and all that can be done with them. */
export function ToolsCard(props: ToolsCardProps): JSX.Element {
  const { tools, sharesPersonData, takesAddons, canMakeCourse } = props;
  const changes = useChanges();
  const ask = useAsk<Asked>();
  const stopped = notListed(tools);
  return (
    <SectionCard
      title={C.TITLE}
      description={C.LEAD}
      actions={<AddButtons ask={ask} takesAddons={takesAddons} />}
    >
      <Stack>
        {sharesPersonData ? null : <Notice>{C.NOTHING_SHARED}</Notice>}
        {stopped === null ? null : <Notice tone="warning">{stopped}</Notice>}
        <ChangeNotice changes={changes} shown={tools} />
        {tools.length > 0 ? (
          <ToolList
            tools={tools}
            sharesPersonData={sharesPersonData}
            canMakeCourse={canMakeCourse}
            takesAddons={takesAddons}
            busy={changes.pending}
            onAsk={(kind, tool) => ask.ask({ kind, tool })}
          />
        ) : (
          <EmptyState icon={<ExpandIcon />} {...C.EMPTY} />
        )}
      </Stack>
      <Dialogs key={ask.times} ask={ask} changes={changes} sharesPersonData={sharesPersonData} />
    </SectionCard>
  );
}
