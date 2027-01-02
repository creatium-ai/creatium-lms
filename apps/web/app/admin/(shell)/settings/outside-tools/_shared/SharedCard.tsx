'use client';

import type { LtiSharedCourse } from '@open-lms/contracts';
import { EmptyState, ExpandIcon, Menu, SectionCard } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { ProblemCard } from '../../../../_list/ProblemCard';
import { AddButton } from '../../sign-in/_screen/AddButton';
import { ChangeNotice } from '../../sign-in/_screen/ChangeNotice';
import * as Rows from '../../sign-in/_screen/styles';
import { useAsk, type Ask } from '../../sign-in/_screen/useAsk';
import { useChanges, type Changes } from '../../sign-in/_screen/useChanges';
import { ToolRows } from '../_screen/styles';
import { AddressesDialog } from './AddressesDialog';
import { ConnectDialog } from './ConnectDialog';
import * as C from './copy';
import type { SharedView } from './load';
import { RemoveShared } from './RemoveShared';
import { ShareDialog } from './ShareDialog';

type RowAsk = keyof typeof C.MENU;
type Asked = { kind: 'add'; shared: null } | { kind: RowAsk; shared: LtiSharedCourse };

interface RowProps {
  shared: LtiSharedCourse;
  onAsk: (kind: RowAsk, shared: LtiSharedCourse) => void;
}

function SharedRow({ shared, onAsk }: RowProps): JSX.Element {
  const items = (Object.keys(C.MENU) as RowAsk[]).map((kind) => ({
    id: kind,
    label: C.MENU[kind],
    danger: kind === 'remove',
    onSelect: () => onAsk(kind, shared),
  }));
  return (
    <Rows.Row>
      <Rows.TokenText>
        <Rows.Name>{shared.course.title}</Rows.Name>
        <Rows.Facts>
          <span>{shared.name}</span>
          <span>{C.readiness(shared)}</span>
        </Rows.Facts>
      </Rows.TokenText>
      <Rows.RowActions>
        <Menu label={C.menuLabel(`${shared.course.title}, ${shared.name}`)} items={items} />
      </Rows.RowActions>
    </Rows.Row>
  );
}

/** The one dialog that was asked for. It is made new each time, so nothing is left in it. */
function Dialogs({ ask, changes }: { ask: Ask<Asked>; changes: Changes }): JSX.Element | null {
  const { asked, open, close } = ask;
  if (asked === null) {
    return null;
  }
  const { kind, shared } = asked;
  const dialog = { open, changes, onClose: close };
  if (kind === 'add') {
    return <ShareDialog {...dialog} />;
  }
  if (kind === 'addresses') {
    return <AddressesDialog open={open} shared={shared} onClose={close} />;
  }
  const About = kind === 'connect' ? ConnectDialog : RemoveShared;
  return <About {...dialog} shared={shared} />;
}

function SharedList({ items }: { items: LtiSharedCourse[] }): JSX.Element {
  const changes = useChanges();
  const ask = useAsk<Asked>();
  return (
    <SectionCard
      title={C.TITLE}
      description={C.LEAD}
      actions={
        <AddButton label={C.ADD.button} onClick={() => ask.ask({ kind: 'add', shared: null })} />
      }
    >
      <Rows.Stack>
        <ChangeNotice changes={changes} shown={items} />
        {items.length > 0 ? (
          <ToolRows aria-label={C.LIST_LABEL} aria-busy={changes.pending || undefined}>
            {items.map((shared) => (
              <SharedRow
                key={shared.id}
                shared={shared}
                onAsk={(kind, about) => ask.ask({ kind, shared: about })}
              />
            ))}
          </ToolRows>
        ) : (
          <EmptyState icon={<ExpandIcon />} {...C.EMPTY} />
        )}
      </Rows.Stack>
      <Dialogs key={ask.times} ask={ask} changes={changes} />
    </SectionCard>
  );
}

/** The courses of this LMS that people open from another one. */
export function SharedCard({ view, path }: { view: SharedView; path: string }): JSX.Element {
  return view.kind === 'list' ? (
    <SharedList items={view.items} />
  ) : (
    <ProblemCard rows={C.ROWS} clearHref={path} problem={view.problem} />
  );
}
