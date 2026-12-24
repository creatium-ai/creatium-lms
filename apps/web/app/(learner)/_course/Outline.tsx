'use client';

import { ChevronDownIcon } from '@open-lms/maker-ui';
import { useEffect, useId, useRef, useState, type JSX, type RefObject } from 'react';
import type { MyModule, MyOutline } from '../../_api/my-outline';
import { VisuallyHidden } from '../../admin/_ui/parts';
import { doneIn, itemsOf } from './outline-model';
import { Head, Items, Modules, More, Panel } from './Outline.styles';
import { OutlineRow } from './OutlineRow';
import { Aside, ModuleTitle, Name } from './OutlineRow.styles';
import { Ring } from './Ring';

const RING = 54;

interface OutlineModuleProps {
  module: MyModule;
  courseId: string;
  currentId: string;
  /** The only module there is: nothing to close. */
  alone: boolean;
}

/** Its name, and how many of its items are done. */
function ModuleName({ module }: { module: MyModule }): JSX.Element {
  const done = doneIn(module.items);
  const total = module.items.length;
  return (
    <>
      <Name>{module.title}</Name>{' '}
      <Aside>
        {done === total ? (
          'Done'
        ) : (
          <>
            {done} of {total}
            <VisuallyHidden> done</VisuallyHidden>
          </>
        )}
      </Aside>
    </>
  );
}

function OutlineModule({ module, courseId, currentId, alone }: OutlineModuleProps): JSX.Element {
  const list = useId();
  const [open, setOpen] = useState(module.items.some(({ id }) => id === currentId));
  return (
    <section>
      <ModuleTitle>
        {alone ? (
          <span>
            <ModuleName module={module} />
          </span>
        ) : (
          <button
            type="button"
            aria-expanded={open}
            aria-controls={list}
            onClick={() => setOpen(!open)}
          >
            <ModuleName module={module} />
            <ChevronDownIcon />
          </button>
        )}
      </ModuleTitle>
      <Items id={list} hidden={!open && !alone}>
        {module.items.map((item) => (
          <OutlineRow
            key={item.id}
            item={item}
            courseId={courseId}
            isCurrent={item.id === currentId}
          />
        ))}
      </Items>
    </section>
  );
}

/** Where the list scrolls by itself, it starts where the open item shows. The page stays put. */
function useCurrentInView(panel: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const list = panel.current;
    const row = list?.querySelector<HTMLElement>('[aria-current]');
    if (!list || !row) {
      return;
    }
    const above = row.getBoundingClientRect().top - list.getBoundingClientRect().top;
    if (above + row.offsetHeight > list.clientHeight) {
      list.scrollTop = above - (list.clientHeight - row.offsetHeight) / 2;
    }
  }, [panel]);
}

interface AllItemsProps {
  /** The id of what it opens. */
  list: string;
  open: boolean;
  onPress: () => void;
}

/** Only there on a phone: the list is closed under its heading until it is asked for. */
const AllItems = ({ list, open, onPress }: AllItemsProps): JSX.Element => (
  <More
    type="button"
    aria-label="All items"
    aria-expanded={open}
    aria-controls={list}
    onClick={onPress}
  >
    <ChevronDownIcon />
  </More>
);

interface OutlineProps {
  outline: MyOutline;
  currentId: string;
}

/** Every module of the course and how far it is, with the items of the open one. Any item opens at any time. */
export function Outline({ outline, currentId }: OutlineProps): JSX.Element {
  const panel = useRef<HTMLElement>(null);
  const title = useId();
  const list = useId();
  const [open, setOpen] = useState(false);
  useCurrentInView(panel);
  const items = itemsOf(outline);
  const modules = outline.modules.filter((module) => module.items.length > 0);
  return (
    <Panel ref={panel} aria-labelledby={title}>
      <Head>
        <Ring value={doneIn(items) / items.length} size={RING} />
        <div>
          <h2 id={title}>Course progress</h2>
          <p>
            {doneIn(items)} of {items.length} done
          </p>
        </div>
        <AllItems list={list} open={open} onPress={() => setOpen(!open)} />
      </Head>
      <Modules id={list} data-open={open}>
        {modules.map((module) => (
          <OutlineModule
            key={module.id}
            module={module}
            courseId={outline.courseId}
            currentId={currentId}
            alone={modules.length === 1}
          />
        ))}
      </Modules>
    </Panel>
  );
}
