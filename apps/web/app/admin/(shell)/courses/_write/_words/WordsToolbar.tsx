'use client';

import type { JSX } from 'react';
import type { useDesk } from '../Desk';
import { History, Lists, StyleChoice } from '../_frame/BasicTools';
import { Marks, Panels, usePanelTools } from '../_frame/TextTools';
import { ToolRow } from '../_frame/ToolRow';
import { Alignment } from '../LineTools';
import { Tool } from '../Tool';
import { plain } from '../WordTools';

type WordsToolbarProps = Pick<ReturnType<typeof useDesk>, 'editor' | 'panel' | 'setPanel'>;

/** The tools for words alone. What has no room goes behind the last button, as for a lesson. */
export function WordsToolbar({ editor, ...panels }: WordsToolbarProps): JSX.Element {
  const { more, togglePanel } = usePanelTools(panels);
  const desk = { editor, panel: panels.panel };
  return (
    <ToolRow
      more={more}
      groups={{
        history: <History editor={editor} />,
        style: <StyleChoice editor={editor} />,
        marks: <Marks editor={editor} />,
        palette: <Panels desk={desk} names={['color', 'highlight']} onPanel={togglePanel} />,
        lists: <Lists editor={editor} />,
        links: <Panels desk={desk} names={['link', 'table']} onPanel={togglePanel} />,
        align: <Alignment editor={editor} />,
        plain: <Tool name="plain" onClick={() => plain(editor)} />,
      }}
    />
  );
}
