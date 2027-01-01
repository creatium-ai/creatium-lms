'use client';

import type { JSX } from 'react';
import type { useDesk } from '../Desk';
import { Alignment, Indentation, Spacing } from '../LineTools';
import { Tool } from '../Tool';
import type { FrameView } from './EditorFrame';
import { EditTools } from '../EditTools';
import { History, Lists, StyleChoice } from './BasicTools';
import { ToolRow } from './ToolRow';
import { useRoller } from './useRoller';
import { Marks, Panels, usePanelTools } from './TextTools';
import { FontChoice, MoreWordTools, plain, Size } from '../WordTools';
import * as S from '../tool-styles';

type Desk = ReturnType<typeof useDesk>;

function Zoom({ view }: { view: FrameView }): JSX.Element {
  return (
    <S.Style
      aria-label="Zoom"
      value={view.zoom}
      onChange={(event) => view.setZoom(Number(event.target.value))}
    >
      {[80, 90, 100, 110, 120].map((percent) => (
        <option key={percent} value={percent}>
          {percent}%
        </option>
      ))}
    </S.Style>
  );
}

function useToolActions({ put, ...panels }: Desk) {
  const { more, togglePanel } = usePanelTools(panels);
  const picture = () => {
    more.close();
    put('picture');
  };
  return { more, togglePanel, picture };
}

export function FrameToolbar({ desk, view }: { desk: Desk; view: FrameView }): JSX.Element {
  const { editor, panel } = desk;
  const { more, togglePanel, picture } = useToolActions(desk);
  const roller = useRoller(editor);
  return (
    <ToolRow
      more={more}
      groups={{
        history: <History editor={editor} roller={roller} />,
        zoom: <Zoom view={view} />,
        style: <StyleChoice editor={editor} />,
        font: <FontChoice editor={editor} />,
        size: <Size editor={editor} />,
        marks: <Marks editor={editor} />,
        palette: <Panels desk={desk} names={['color', 'highlight']} onPanel={togglePanel} />,
        links: <Panels desk={desk} names={['link', 'embed']} onPanel={togglePanel} />,
        picture: <Tool name="picture" disabled={desk.isAdding} onClick={picture} />,
        align: <Alignment editor={editor} />,
        spacing: <Spacing editor={editor} />,
        lists: <Lists editor={editor} />,
        indent: <Indentation editor={editor} />,
        plain: <Tool name="plain" onClick={() => plain(editor)} />,
        plus: (
          <Tool
            name="plus"
            isOpen={desk.menu.way !== null}
            disabled={desk.isAdding}
            onClick={desk.menu.toggle}
          />
        ),
      }}
    >
      <S.Tools>
        <MoreWordTools editor={editor} />
      </S.Tools>
      <EditTools editor={editor} panel={panel} onPanel={togglePanel} />
    </ToolRow>
  );
}
