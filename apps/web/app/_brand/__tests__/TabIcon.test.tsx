import { act, cleanup, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { TabIcon, OrganizationIcon } from '../TabIcon';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const icons = () =>
  Array.from(document.head.querySelectorAll('link[rel="icon"]'), (link) =>
    link.getAttribute('href'),
  );
const page = (logo: string | null) => (
  <TabIcon>
    <OrganizationIcon logo={logo} />
  </TabIcon>
);

it('starts with Maker, updates only after decode and restores Maker on removal', async () => {
  vi.stubGlobal(
    'Image',
    class extends Image {
      override decode = vi.fn().mockResolvedValue(undefined);
    },
  );
  const drawImage = vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    drawImage,
  } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,icon');
  const width = vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(80);
  vi.spyOn(HTMLImageElement.prototype, 'naturalHeight', 'get').mockReturnValue(60);
  const view = render(page(null));
  expect(icons()).toEqual(['/maker-icon.svg']);
  await act(async () => view.rerender(page('/learner-api/me/logo?v=1')));
  expect(drawImage).toHaveBeenCalledWith(expect.any(HTMLImageElement), 0, 8, 64, 48);
  expect(icons()).toEqual(['data:image/png;base64,icon']);
  await act(async () => view.rerender(page('/learner-api/me/logo?v=2')));
  expect(drawImage).toHaveBeenCalledTimes(2);
  expect(drawImage.mock.calls[1]?.[0].src).toContain('/learner-api/me/logo?v=2');
  // A wide one would be a speck, and the square one before it is gone.
  width.mockReturnValue(200);
  await act(async () => view.rerender(page('/learner-api/me/logo?v=3')));
  expect(drawImage).toHaveBeenCalledTimes(2);
  expect(icons()).toEqual(['/maker-icon.svg']);
  width.mockReturnValue(60);
  await act(async () => view.rerender(page('/learner-api/me/logo?v=4')));
  expect(icons()).toEqual(['data:image/png;base64,icon']);
  view.rerender(page(null));
  expect(icons()).toEqual(['/maker-icon.svg']);
});

it('keeps the default if the new logo fails and the previous request finishes late', async () => {
  const previous = Promise.withResolvers<void>();
  const draw = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  const decode = vi
    .fn()
    .mockReturnValueOnce(previous.promise)
    .mockRejectedValueOnce(new Error('unavailable'));
  vi.stubGlobal(
    'Image',
    class extends Image {
      override decode = decode;
    },
  );
  const view = render(page('/learner-api/me/logo?v=1'));
  await act(async () => view.rerender(page('/learner-api/me/logo?v=2')));
  await act(async () => previous.resolve());
  expect(draw).not.toHaveBeenCalled();
  expect(icons()).toEqual(['/maker-icon.svg']);
});

it('restores the installation icon on reset even when the logo fails to decode', async () => {
  vi.stubGlobal(
    'Image',
    class extends Image {
      override decode = () =>
        this.src.endsWith('/logo') ? Promise.reject(new Error('broken')) : Promise.resolve();
    },
  );
  const shell = (icon: string | null) => (
    <TabIcon install="/site">
      <OrganizationIcon logo="/logo" icon={icon} />
    </TabIcon>
  );
  const view = render(shell('/own'));
  await act(async () => {});
  expect(icons()).toEqual(['/own']);
  await act(async () => view.rerender(shell(null)));
  expect(icons()).toEqual(['/site']);
});

it('prefers a decoded company icon, ignores a late install and falls back on failure', async () => {
  const install = Promise.withResolvers<void>();
  vi.stubGlobal(
    'Image',
    class extends Image {
      override decode = () => {
        if (this.src.endsWith('/site')) {
          return install.promise;
        }
        return this.src.endsWith('/bad') ? Promise.reject(new Error('broken')) : Promise.resolve();
      };
    },
  );
  const draw = vi.spyOn(HTMLCanvasElement.prototype, 'getContext');
  const shell = (icon: string) => (
    <TabIcon install="/site">
      <OrganizationIcon logo="/wide" icon={icon} />
    </TabIcon>
  );
  const view = render(shell('/own'));
  await act(async () => install.resolve());
  expect(icons()).toEqual(['/own']);
  expect(draw).not.toHaveBeenCalled();
  await act(async () => view.rerender(shell('/bad')));
  expect(icons()).toEqual(['/own']);
  await act(async () => view.rerender(<TabIcon install="/site">{null}</TabIcon>));
  expect(icons()).toEqual(['/site']);
  await act(async () =>
    view.rerender(
      <TabIcon key="another" install="/bad">
        {null}
      </TabIcon>,
    ),
  );
  expect(icons()).toEqual(['/maker-icon.svg']);
});
