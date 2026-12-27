import { act, useRef, useState } from 'react';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { useTypedEarly } from '../useTypedEarly';

const kept = vi.fn();

function Form() {
  const input = useRef<HTMLInputElement>(null);
  const [name, setName] = useState('');
  const keep = (typed: string) => {
    kept(typed);
    setName(typed);
  };
  useTypedEarly([{ input, value: name, keep }]);
  return (
    <>
      <input ref={input} value={name} onChange={(event) => setName(event.target.value)} />
      <output>{name}</output>
    </>
  );
}

async function openWith(typed: string) {
  kept.mockReset();
  const page = document.createElement('div');
  page.innerHTML = renderToString(<Form />);
  page.querySelector('input')!.value = typed;
  await act(async () => {
    hydrateRoot(page, <Form />);
  });
  return page;
}

it('keeps what was typed before the page could react', async () => {
  const page = await openWith('River Mill');
  expect(page.querySelector('output')!.textContent).toBe('River Mill');
  expect(page.querySelector('input')!.value).toBe('River Mill');
  expect(kept).toHaveBeenCalledOnce();
});

it('changes nothing where nothing was typed', async () => {
  await openWith('');
  expect(kept).not.toHaveBeenCalled();
});
