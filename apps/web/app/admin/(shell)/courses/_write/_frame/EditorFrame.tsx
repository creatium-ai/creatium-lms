'use client';

import useMediaQuery from '@mui/material/useMediaQuery';
import { useRef, useState, type CSSProperties, type JSX, type ReactNode } from 'react';
import { Desk, type useDesk } from '../Desk';
import { Sheet, WriterTitle } from '../Sheet';
import type { Writing } from '../useWriting';
import { FrameMenus } from './FrameMenus';
import { FrameToolbar } from './FrameToolbar';
import { Outline } from './Outline';
import { PrintPage } from './PrintPage';
import type { useHistory } from './useHistory';
import { PageMenu } from './PageMenu';
import { SelectionTools } from './SelectionTools';
import * as S from './styles';

interface Props {
  desk: ReturnType<typeof useDesk>;
  history: ReturnType<typeof useHistory>;
  writing: Writing;
  note: ReactNode;
  out: ReactNode;
}

function useFrameView() {
  const wide = useMediaQuery('(min-width: 1280px)');
  const [zoom, setZoom] = useState(100);
  const [outline, setOutline] = useState<boolean>();
  const [ruler, setRuler] = useState(false);
  const title = useRef<HTMLTextAreaElement>(null);
  return {
    title,
    wide,
    zoom,
    setZoom,
    outline: outline ?? wide,
    setOutline,
    ruler,
    setRuler,
  };
}

export type FrameView = ReturnType<typeof useFrameView>;

/** Mirror the title on the sheet without adding it to the stored document. */
function Heading({ view, title }: { view: FrameView; title: string }): JSX.Element | null {
  if (!title.trim()) {
    return null;
  }
  return (
    <S.Heading>
      <button type="button" onClick={() => view.title.current?.focus()}>
        {title}
      </button>
    </S.Heading>
  );
}

function Ruler(): JSX.Element {
  return (
    <S.Ruler aria-hidden="true" style={{ zoom: 'var(--sheet-zoom)' }}>
      {[1, 2, 3, 4, 5, 6].map((mark) => (
        <span key={mark}>{mark}</span>
      ))}
    </S.Ruler>
  );
}

export function EditorFrame({ desk, writing, note, out, history }: Props): JSX.Element {
  const view = useFrameView();
  if (history.screen) {
    return history.screen(view.zoom);
  }
  const { editor } = desk;
  return (
    <S.Frame data-lesson-print style={{ '--sheet-zoom': view.zoom / 100 } as CSSProperties}>
      <PrintPage />
      <S.Header ref={history.header}>
        <S.Top>
          <WriterTitle editor={editor} writing={writing} inputRef={view.title} />
          {note}
          {out}
          <FrameMenus
            desk={desk}
            view={view}
            title={writing.title}
            onHistory={desk.isAdding ? null : history.show}
          />
        </S.Top>
        <Desk {...desk}>
          <FrameToolbar desk={desk} view={view} />
        </Desk>
        {view.ruler && <Ruler />}
      </S.Header>
      <Workspace desk={desk} writing={writing} view={view} />
      <SelectionTools desk={desk} />
      <PageMenu desk={desk} />
    </S.Frame>
  );
}

function Workspace({ desk, writing, view }: Pick<Props, 'desk' | 'writing'> & { view: FrameView }) {
  const { editor, menu } = desk;
  return (
    <S.Workspace
      data-lesson-print
      style={{
        gridTemplateColumns: view.wide
          ? `minmax(0,1fr) ${(816 * view.zoom) / 100}px minmax(0,1fr)`
          : undefined,
      }}
    >
      {view.outline && (
        <Outline editor={editor} reveal={!view.wide} onClose={() => view.setOutline(false)} />
      )}
      <S.Paper data-lesson-print style={{ zoom: 'var(--sheet-zoom)' }}>
        <Sheet
          editor={editor}
          writing={writing}
          menu={menu}
          zoom={view.zoom / 100}
          heading={<Heading view={view} title={writing.title} />}
        />
      </S.Paper>
    </S.Workspace>
  );
}
