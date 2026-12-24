'use client';

import type { OrgUnit } from '@open-lms/contracts';
import { EmptyState, SearchField } from '@open-lms/maker-ui';
import { useRef, useState, type JSX } from 'react';
import { AdminIcon } from '../../../_ui/AdminIcon';
import { Card } from '../../../_ui/parts';
import { NO_UNITS, SEARCH_LABEL } from '../_copy/org-tree';
import { useOnceTrue } from '../_data/useOnceTrue';
import { SearchBox, Stack } from './styles';
import { groupOf, itemsOf, TOP, type TreeState } from './tree-state';
import { useOrgTree } from './TreeProvider';
import { UnitResults } from './UnitResults';
import { UnitTree } from './UnitTree';

const SEARCH_WAIT_MS = 300;
const SEARCH_MAX = 100;
/** With no more teams than this, looking is quicker than a search. */
const FEW = 8;

/** Whether there are more than a few teams: the ones read so far, and those known to be inside them. */
function isMany(state: TreeState): boolean {
  const inside = Object.values(state.units).reduce((sum, unit) => sum + unit.childCount, 0);
  return itemsOf(state, TOP).length + inside > FEW || groupOf(state, TOP).next !== null;
}

function NoUnits(): JSX.Element {
  const { canManage } = useOrgTree();
  return (
    <EmptyState
      icon={<AdminIcon name="orgTree" />}
      title={NO_UNITS.title}
      body={canManage ? NO_UNITS.manage : NO_UNITS.read}
    />
  );
}

/** The search box over the tree; while there is something in it, what it finds takes the tree's place. */
function Units(): JSX.Element {
  const tree = useOrgTree();
  const box = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const search = text.trim();
  const searchable = useOnceTrue(isMany(tree.state));
  const choose = async (unit: OrgUnit): Promise<void> => {
    await tree.reveal(unit);
    setText('');
    tree.select(unit.id);
    tree.focusTree();
  };
  const clear = (): void => {
    setText('');
    box.current?.focus();
  };
  return (
    <Stack data-roomy>
      {searchable ? (
        <SearchBox role="search">
          <SearchField
            ref={box}
            size="md"
            aria-label={SEARCH_LABEL}
            placeholder={SEARCH_LABEL}
            value={text}
            maxLength={SEARCH_MAX}
            debounceMs={SEARCH_WAIT_MS}
            onChange={setText}
          />
        </SearchBox>
      ) : null}
      {search === '' ? (
        <UnitTree />
      ) : (
        <UnitResults search={search} onChoose={(unit) => void choose(unit)} onClear={clear} />
      )}
    </Stack>
  );
}

/** The tree under its search box. There is nothing to search or count until the first unit is there. */
export function TreePanel(): JSX.Element {
  const { state } = useOrgTree();
  const empty = groupOf(state, TOP).status === 'loaded' && itemsOf(state, TOP).length === 0;
  return empty ? (
    <Card>
      <NoUnits />
    </Card>
  ) : (
    <Units />
  );
}
