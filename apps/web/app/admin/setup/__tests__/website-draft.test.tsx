import { logo, icon, look, key, read, result, content } from './website-kit';
import { screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { changeLookAction, changePictureAction } from '../../(shell)/brand/_screen/actions';
import { shrinkFor } from '../../(shell)/brand/_screen/shrink';
import { suggestBrand, suggestPictures } from '../../(shell)/brand/_screen/website';
import { openWizard, OWNER, PLAIN, press, reload } from './kit';

it('keeps the icon and the version it replaces across a reload', async () => {
  openWizard('', { brand: { ...PLAIN, iconVersion: 'first' } });
  read();
  await result();
  reload({ brand: { ...PLAIN, iconVersion: 'newer' } });
  press('Continue');
  await content();
  expect(changePictureAction).toHaveBeenCalledWith('icon', icon, 'first');
});

it('clears website choices on Skip', async () => {
  openWizard();
  read();
  await result();
  press('Skip');
  expect(sessionStorage.getItem(key)).toBeNull();
  press('Back');
  press('Continue');
  await content();
  expect(changePictureAction).not.toHaveBeenCalled();
});

it('reads an older draft without a tab icon', async () => {
  sessionStorage.setItem(
    key,
    JSON.stringify({ owner: OWNER, look, pictures: { logo }, lost: [], tried: false }),
  );
  openWizard();
  press('Continue');
  await content();
  expect(changePictureAction).toHaveBeenCalledExactlyOnceWith('logo', logo);
  expect(changeLookAction).toHaveBeenCalledWith(look);
});

it('keeps the logo when the tab icon does not fit and names what was lost', async () => {
  const save = Storage.prototype.setItem;
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, name, value) {
    if (value.length > 1000) {
      throw new DOMException('No room', 'QuotaExceededError');
    }
    save.call(this, name, value);
  });
  vi.mocked(shrinkFor)
    .mockResolvedValueOnce(logo)
    .mockResolvedValueOnce({ ...icon, data: 'A'.repeat(2000) });
  openWizard();
  read();
  await result();
  reload();
  expect(screen.getByRole('alert').textContent).toBe(
    'Your tab icon was too large to keep in this tab. Read your website again.',
  );
  press('Continue');
  await content();
  expect(changePictureAction).toHaveBeenCalledExactlyOnceWith('logo', logo);
});

it('names an unsaved tab icon and keeps it after a failed save and Skip', async () => {
  vi.mocked(suggestBrand).mockResolvedValue({ kind: 'ready', value: { brand: null } });
  vi.mocked(suggestPictures).mockResolvedValue({
    kind: 'ready',
    value: { logos: [], photos: [], icon },
  });
  vi.mocked(changePictureAction).mockResolvedValue({ kind: 'failed' });
  openWizard();
  read();
  await result();
  press('Continue');
  await screen.findByText(/your tab icon stays in this tab/);
  press('Skip');
  press('Skip');
  press('Skip');
  await screen.findByText(/Your tab icon is not saved yet/);
});

it('explains why the last tab icon cannot be saved again', async () => {
  vi.mocked(changePictureAction).mockResolvedValueOnce({ kind: 'failed' });
  openWizard();
  read();
  await result();
  press('Continue');
  await screen.findByText(/stay in this tab/);
  press('Skip');
  press('Skip');
  press('Skip');
  await screen.findByRole('button', { name: 'Save again' });
  vi.mocked(changePictureAction)
    .mockResolvedValueOnce({ kind: 'done', brand: { ...PLAIN, look, logo: '/logo' } })
    .mockResolvedValueOnce({ kind: 'icon_changed' });
  press('Save again');
  const warning = await screen.findByText(/The tab icon changed/);
  expect(warning.closest('[role="status"]')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Save again' })).toBeNull();
  expect(sessionStorage.getItem(key)).toBeNull();
});
