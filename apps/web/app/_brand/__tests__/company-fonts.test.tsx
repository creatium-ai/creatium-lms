import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { useLayoutEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../test/render';
import { CompanyFontCard } from '../../admin/(shell)/brand/_font/CompanyFontCard';
import { useBrand } from '../../admin/(shell)/brand/_screen/use-brand';
import { changeLookAction } from '../../admin/(shell)/brand/_screen/actions';
import { COPY, failureOf } from '../../admin/(shell)/brand/_screen/copy';
import { LiveState } from '../../admin/(shell)/brand/_screen/LiveState';
import { CompanyFontScope, useCompanyFonts } from '../CompanyFonts';

const page = vi.hoisted(() => ({ id: 'oak' }));
vi.mock(
  'next/navigation',
  async () => (await import('../../../test/next-navigation')).navigationMock,
);
vi.mock('../../admin/(shell)/brand/_screen/actions', () => ({
  changeLookAction: vi.fn(),
  changePictureAction: vi.fn(),
  changeThemeAction: vi.fn(),
}));
function SharedBrand({ onReady }: { onReady: () => void }) {
  const brand = useBrand(
    {
      name: null,
      look: null,
      theme: null,
      logo: null,
      background: null,
      signIn: null,
      icon: null,
      adminHome: null,
    },
    'paper',
  );
  // Click as soon as Publish becomes enabled, before React runs passive effects.
  useLayoutEffect(() => {
    if (brand.changed) {
      onReady();
    }
  }, [brand.changed, onReady]);
  return (
    <>
      <button onClick={() => brand.setColor('#123456')}>Pick color</button>
      <LiveState brand={brand} />
      <CompanyFontCard draft={brand.font} busy={brand.busy} />
    </>
  );
}
vi.mock('../../_lms/page-lms', () => ({ pageLms: () => page.id }));
const fonts = new Set<FontFace>();
const old = Object.getOwnPropertyDescriptor(document, 'fonts');
const send = vi.fn<typeof fetch>();
const font = () =>
  new Response('wOF2', { headers: { 'content-length': '4', 'content-type': 'font/woff2' } });
const missing = () => new Response(null, { status: 404 });
function Status() {
  const value = useCompanyFonts();
  return <span>{value?.busy ? 'Loading' : (value?.fonts.Regular?.family ?? 'Inter')}</span>;
}
function tree(id: string) {
  return (
    <CompanyFontScope company={id} key={id}>
      <Status />
    </CompanyFontScope>
  );
}

beforeEach(() => {
  page.id = 'oak';
  send.mockReset();
  Object.defineProperty(document, 'fonts', { configurable: true, value: fonts });
  vi.stubGlobal('fetch', send);
  vi.stubGlobal(
    'FontFace',
    class {
      constructor(readonly family: string) {}
      load = async () => this;
    },
  );
});
afterEach(() => {
  cleanup();
  fonts.clear();
  vi.unstubAllGlobals();
  if (old) {
    Object.defineProperty(document, 'fonts', old);
  } else {
    Reflect.deleteProperty(document, 'fonts');
  }
});
describe('signed-in company typography', () => {
  it('uses Brand Publish and Undo, preserving the selection after a quota refusal', async () => {
    send
      .mockResolvedValueOnce(missing())
      .mockResolvedValueOnce(new Response(null, { status: 409 }));
    const onReady = vi.fn<() => void>();
    const screen = renderInTheme(
      <CompanyFontScope company="oak">
        <SharedBrand onReady={onReady} />
      </CompanyFontScope>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Change font' }));
    await waitFor(() =>
      expect((screen.getByRole('checkbox') as HTMLInputElement).disabled).toBe(false),
    );
    fireEvent.click(screen.getByRole('checkbox'));
    const input = await screen.findByLabelText('Regular font', { selector: 'input' });
    const header = new DataView(new ArrayBuffer(32));
    header.setUint32(0, 0x00010000);
    header.setUint16(4, 1);
    header.setUint32(20, 28);
    header.setUint32(24, 4);
    const file = Object.assign(new File([header.buffer], 'Sample.ttf'), {
      arrayBuffer: async () => header.buffer,
    });
    const choose = () => fireEvent.change(input, { target: { files: [file] } });
    choose();
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    expect(send).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Publish' })).toBeNull();
    onReady.mockImplementationOnce(() => screen.getByRole('button', { name: 'Publish' }).click());
    fireEvent.change(await screen.findByLabelText('Regular font', { selector: 'input' }), {
      target: { files: [file] },
    });
    await screen.findByText(/company storage/);
    expect(screen.getByText('Sample.ttf')).toBeTruthy();
    expect(send.mock.calls[1]?.[0]).toBe('/admin-api/brand/fonts/1');
    expect(send.mock.calls[1]?.[1]?.headers).toMatchObject({ 'x-confirm-font-license': 'true' });
  });
  it('keeps a lost color warning after Undo and a successful font-only publish', async () => {
    const version = '7d3f8f0e-5a55-4a1e-9f0c-1f1f8a4f0b11';
    const regular = font();
    regular.headers.set('x-brand-font-version', version);
    send
      .mockResolvedValueOnce(regular)
      .mockResolvedValueOnce(missing())
      .mockResolvedValueOnce(missing())
      .mockResolvedValueOnce(Response.json({ version }))
      .mockResolvedValueOnce(missing());
    vi.mocked(changeLookAction).mockResolvedValueOnce({ kind: 'unreachable' });
    const screen = renderInTheme(
      <CompanyFontScope company="oak">
        <SharedBrand onReady={vi.fn()} />
      </CompanyFontScope>,
    );
    const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
    click('Pick color');
    click(COPY.publish);
    await screen.findByText(failureOf('unreachable'));
    click(COPY.undo);
    click('Change font');
    fireEvent.click(screen.getByRole('checkbox'));
    click('Remove Regular font');
    click(COPY.publish);
    await waitFor(() => expect(send).toHaveBeenCalledTimes(5));
    expect(screen.getByText(failureOf('unreachable'))).toBeTruthy();
    expect(screen.queryByText(COPY.published)).toBeNull();
  });
  it('uses Inter without requesting optional styles until regular is available', async () => {
    send.mockResolvedValueOnce(missing());
    const screen = render(tree('oak'));
    await screen.findByText('Inter');
    expect(send).toHaveBeenCalledTimes(1);
  });
  it('accepts the verified decoded size even when a proxy changed Content-Length', async () => {
    send
      .mockResolvedValueOnce(
        new Response('wOF2', {
          headers: {
            'content-type': 'font/woff2',
            'x-brand-font-size': '4',
            'content-length': '11',
          },
        }),
      )
      .mockResolvedValueOnce(missing())
      .mockResolvedValueOnce(missing());
    const screen = render(tree('oak'));
    await screen.findByText(/^Company-/);
    expect(send).toHaveBeenCalledTimes(3);
  });
  it('removes old faces on a company switch and tolerates missing optional styles', async () => {
    send
      .mockResolvedValueOnce(font())
      .mockResolvedValueOnce(font())
      .mockResolvedValueOnce(missing());
    const screen = render(tree('oak'));
    await screen.findByText(/^Company-/);
    await waitFor(() => expect(fonts.size).toBe(2));
    send.mockResolvedValueOnce(missing());
    page.id = 'pine';
    screen.rerender(tree('pine'));
    expect(fonts.size).toBe(0);
    await screen.findByText('Inter');
  });
  it('ignores a late response when another company opens', async () => {
    let answer: (response: Response) => void = () => {};
    send.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    );
    const screen = render(tree('oak'));
    page.id = 'pine';
    send.mockResolvedValueOnce(missing());
    screen.rerender(tree('pine'));
    answer(font());
    await screen.findByText('Inter');
    expect(fonts.size).toBe(0);
    expect(send).toHaveBeenCalledTimes(2);
  });
});
