'use client';

import { createContext, useContext, useState, type ReactNode, type RefCallback } from 'react';
import { createPortal } from 'react-dom';

const Destination = createContext<RefCallback<HTMLDivElement> | null>(null);

/** Grades follow the course, unless a full-screen lesson covers the page. */
export function GradePlacement({ children, grades }: { children: ReactNode; grades: ReactNode }) {
  const [place, setPlace] = useState<HTMLDivElement | null>(null);
  return (
    <Destination value={grades ? setPlace : null}>
      {children}
      {place && grades ? createPortal(grades, place) : grades}
    </Destination>
  );
}

/** A place inside the lesson's own scroll area for the same course grades. */
export function GradeSlot({ className }: { className: string | undefined }) {
  const ref = useContext(Destination);
  return ref ? <div ref={ref} className={className} /> : null;
}
