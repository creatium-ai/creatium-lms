'use client';

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type JSX,
  type ReactNode,
} from 'react';
import { ToolIcon } from '../ToolIcon';
import { WRITE_COPY as C } from '../write-copy';
import * as S from '../tool-styles';

// Remove whole groups in this order. The add and overflow buttons always stay in the row.
const PRIORITY = [
  'plain',
  'spacing',
  'indent',
  'align',
  'picture',
  'zoom',
  'lists',
  'font',
  'size',
  'palette',
  'links',
  'history',
  'style',
  'marks',
] as const;
type Group = (typeof PRIORITY)[number];
type Groups = Partial<Record<Group | 'plus', ReactNode>>;

export function overflowFor(widths: ReadonlyMap<string, number>, available: number): Set<string> {
  let needed = Array.from(widths.values()).reduce((total, width) => total + width, 0);
  const moved = new Set<string>();
  for (const group of PRIORITY) {
    if (needed <= available) {
      break;
    }
    const width = widths.get(group);
    if (width) {
      moved.add(group);
      needed -= width;
    }
  }
  return moved;
}

function useOverflow() {
  const row = useRef<HTMLDivElement>(null);
  const [moved, setMoved] = useState(new Set<string>());
  useLayoutEffect(() => {
    const bar = row.current;
    if (!bar) {
      return;
    }
    const groups = bar.querySelectorAll<HTMLElement>('[data-group]');
    const measure = () => {
      const widths = new Map<string, number>();
      groups.forEach((node) => widths.set(node.dataset.group!, node.getBoundingClientRect().width));
      const next = overflowFor(widths, bar.getBoundingClientRect().width);
      if (next.size !== moved.size) {
        setMoved(next);
      }
    };
    measure();
    if (typeof ResizeObserver === 'undefined') {
      return;
    }
    const observer = new ResizeObserver(measure);
    observer.observe(bar);
    groups.forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, [moved]);
  return { row, moved };
}

export function useMore() {
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) {
      return;
    }
    const outside = ({ target }: Event) => {
      if (
        target instanceof Node &&
        !panel.current?.contains(target) &&
        !button.current?.contains(target)
      ) {
        setOpen(false);
      }
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);
  const close = () => {
    // Give keyboard users a starting point if the new panel does not take focus.
    if (open && panel.current?.contains(document.activeElement)) {
      button.current?.focus();
    }
    setOpen(false);
  };
  return { open, setOpen, button, panel, close };
}

export function ToolRow({
  groups,
  more,
  children,
}: {
  groups: Groups;
  more: ReturnType<typeof useMore>;
  children?: ReactNode;
}): JSX.Element {
  const { row, moved } = useOverflow();
  const tools = (overflow: boolean) =>
    Object.entries(groups).map(([name, controls]) =>
      moved.has(name) === overflow ? (
        <S.Tools key={name} data-group={name}>
          {controls}
        </S.Tools>
      ) : null,
    );
  return (
    <S.Toolbar ref={row} role="toolbar" aria-label={C.tools}>
      {tools(false)}
      <More more={more} extra={children}>
        {tools(true)}
      </More>
    </S.Toolbar>
  );
}

function More({
  children,
  extra,
  more,
}: {
  children: ReactNode;
  extra: ReactNode;
  more: ReturnType<typeof useMore>;
}): JSX.Element {
  const { button, panel, open, setOpen } = more;
  const id = useId();
  return (
    <>
      <S.Tools data-group="more">
        <S.Tool
          ref={button}
          type="button"
          aria-label={C.more}
          title={C.more}
          aria-controls={id}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <ToolIcon name="more" />
        </S.Tool>
      </S.Tools>
      <S.Overflow ref={panel} id={id} role="group" aria-label={C.more} aria-hidden={!open}>
        {children}
        {open && extra}
      </S.Overflow>
    </>
  );
}
