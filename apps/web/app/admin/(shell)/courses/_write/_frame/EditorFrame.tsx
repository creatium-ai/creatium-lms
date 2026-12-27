'use client';

import useMediaQuery from '@mui/material/useMediaQuery';
import { useRef, useState, type JSX, type ReactNode } from 'react';
import { Desk, type useDesk } from '../Desk';
import { Sheet, WriterTitle } from '../Sheet';
import type { Writing } from '../useWriting';
import { FrameMenus } from './FrameMenus';
import { FrameToolbar } from './FrameToolbar';
import { Outline } from './Outline';
import * as S from './styles';

interface Props {
  desk: ReturnType<typeof useDesk>;
  writing: Writing;
  note: ReactNode;
  out: ReactNode;
}

function useFrameView() {
  const wide = useMediaQuery('(min-width: 1280px)');
  const [outline, setOutline] = useState<boolean>();
  const [ruler, setRuler] = useState<boolean>();
  const title = useRef<HTMLTextAreaElement>(null);
  return { title, wide, outline: outline ?? wide, setOutline, ruler: ruler ?? wide, setRuler };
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

/** Only the position of the controls changes. The editor, saver and exit action are shared. */
export function EditorFrame({ desk, writing, note, out }: Props): JSX.Element {
  const view = useFrameView();
  const { editor, menu } = desk;
  return (
    <S.Frame>
      <S.Header>
        <S.Top>
          <WriterTitle editor={editor} writing={writing} inputRef={view.title} />
          {note}
          {out}
          <FrameMenus desk={desk} view={view} />
        </S.Top>
        <Desk {...desk}>{view.wide ? <FrameToolbar desk={desk} /> : null}</Desk>
        {view.ruler && (
          <S.Ruler aria-hidden="true">
            {[1, 2, 3, 4, 5, 6].map((mark) => (
              <span key={mark}>{mark}</span>
            ))}
          </S.Ruler>
        )}
      </S.Header>
      <S.Workspace>
        {view.outline && <Outline editor={editor} onClose={() => view.setOutline(false)} />}
        <S.Paper>
          <Sheet
            editor={editor}
            writing={writing}
            menu={menu}
            heading={<Heading view={view} title={writing.title} />}
          />
        </S.Paper>
      </S.Workspace>
    </S.Frame>
  );
}
