import type { JSX, ReactNode } from 'react';
import ui from './ui.module.css';

export function Panel({ children }: { children: ReactNode }): JSX.Element {
  return <div className={ui.pane}>{children}</div>;
}
