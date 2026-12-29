import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const hooks = registerHooks({
  resolve(name, context, next) {
    return name === 'electron'
      ? { shortCircuit: true, url: import.meta.resolve('./electron.mjs') }
      : next(name, context);
  },
});
const { applyBrand, refreshBrand, updateIdentity } = await import('../../identity.mjs');
const { attachBar, barState } = await import('../../chrome/bar.mjs');
const { Background } = await import('../desktop.mjs');
const { loadSite } = await import('../../windows.mjs');
const { subscription } = await import('../../calendar/desktop.mjs');
const { attachQuick, show } = await import('../../quick/desktop.mjs');
hooks.deregister();
export { attachBar, attachQuick, show, subscription };
export { applyBrand, refreshBrand, updateIdentity, barState, Background, loadSite };

export const address = 'https://learn.example/admin';

export function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'desktop-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'background.json');
  const start = () => {
    const background = new Background(
      () => {},
      () => {},
    );
    background.startTray = () => {};
    background.start(file);
    return background;
  };
  return { file, start, saved: () => JSON.parse(readFileSync(file, 'utf8')) };
}
