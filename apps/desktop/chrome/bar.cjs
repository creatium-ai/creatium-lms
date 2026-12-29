/* global require, document, createImageBitmap, Blob */
// eslint-disable-next-line @typescript-eslint/no-require-imports -- Sandboxed Electron preload.
const { contextBridge, ipcRenderer } = require('electron');
const run = (action) => ipcRenderer.invoke('bar-action', action);
contextBridge.exposeInMainWorld('bar', {
  subscribe: (update, focus) => {
    ipcRenderer.on('bar-state', (_event, state) => update(state));
    ipcRenderer.on('focus-site', () => focus());
    return run('state').then(update);
  },
  retry: () => run('retry'),
  back: () => run('back'),
  forward: () => run('forward'),
  reload: () => run('reload'),
  switch: () => run('switch'),
  find: () => run('find'),
  today: () => run('today'),
  settings: () => run('settings'),
});

ipcRenderer.on('icon-decode', async (_event, type, bytes) => {
  try {
    const image = await createImageBitmap(new Blob([bytes], { type }));
    if (image.width > 256 || image.height > 256) {
      image.close();
      throw new Error('Invalid icon');
    }
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const scale = 256 / Math.max(image.width, image.height);
    const w = image.width * scale,
      h = image.height * scale;
    canvas.getContext('2d').drawImage(image, (256 - w) / 2, (256 - h) / 2, w, h);
    image.close();
    canvas.toBlob(
      async (blob) =>
        ipcRenderer.send('icon-png', blob && new Uint8Array(await blob.arrayBuffer())),
      'image/png',
    );
  } catch {
    ipcRenderer.send('icon-png', null);
  }
});
