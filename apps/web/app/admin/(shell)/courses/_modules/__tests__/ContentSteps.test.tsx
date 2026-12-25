import { MakerProvider } from '@open-lms/maker-ui';
import { cleanup, screen } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { SaveOrNext } from '../ContentSteps';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

const next = (
  <SaveOrNext
    course={{ id: 'c1', title: 'Price talk', published: false }}
    isDirty={false}
    isSaving={false}
    save={vi.fn()}
    go={vi.fn()}
  />
);

afterEach(cleanup);

describe('the way on from a draft', () => {
  it('cannot be pressed in the page as the server draws it, as nothing would hear it', () => {
    const drawn = document.createElement('div');
    drawn.innerHTML = renderToString(<MakerProvider>{next}</MakerProvider>);
    expect(drawn.querySelector('button')?.disabled).toBe(true);
  });

  it('can be pressed once the page runs', () => {
    renderInTheme(next);
    const button = screen.getByRole<HTMLButtonElement>('button', { name: 'Next: review' });
    expect(button.disabled).toBe(false);
  });
});
