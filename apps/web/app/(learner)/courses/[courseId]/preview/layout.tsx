import type { ReactNode } from 'react';
import { PreviewRoom } from '../../../_preview/room';

/** It stays while the author goes from lesson to lesson, and with it what they have done. */
export default function PreviewLayout({ children }: { children: ReactNode }) {
  return <PreviewRoom>{children}</PreviewRoom>;
}
