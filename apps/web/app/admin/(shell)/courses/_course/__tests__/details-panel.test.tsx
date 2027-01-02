import { cleanup, fireEvent, screen } from '@testing-library/react';
import { useState, type JSX } from 'react';
import { afterEach, expect, it } from 'vitest';
import { aCourse } from '../../../../../../test/courses';
import { renderInTheme } from '../../../../../../test/render';
import { DetailsPanel } from '../DetailsPanel';

afterEach(cleanup);

function Card({ name }: { name: string }): JSX.Element {
  const [open, setOpen] = useState(false);
  return <button onClick={() => setOpen(true)}>{open ? `${name} is open` : name}</button>;
}

// Each card is keyed by the course, and one that is not there leaves a gap, as on the page.
const panel = (): JSX.Element => {
  const course = aCourse();
  return (
    <DetailsPanel
      {...{ course, state: 'published', content: { kind: 'whole' } }}
      announcements={<Card key={course.id} name="Announcements" />}
      discussion={null}
      glossary={<Card key={course.id} name="Glossary" />}
      wiki={<Card key={course.id} name="Wiki" />}
      canEdit
    />
  );
};

it.each(['Announcements', 'Glossary', 'Wiki'])(
  'keeps %s, and what is open in it, when the page is read again',
  (name) => {
    const { rerender } = renderInTheme(panel());
    fireEvent.click(screen.getByRole('button', { name }));
    rerender(panel());
    expect(screen.getByRole('button', { name: `${name} is open` })).toBeTruthy();
    // No card is left behind beside a new one.
    expect(screen.getAllByRole('button')).toHaveLength(3);
  },
);
