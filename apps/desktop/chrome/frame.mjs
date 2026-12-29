import process from 'node:process';
import { pathToFileURL } from 'node:url';

export function titleBar(height = 40, platform = process.platform) {
  if (platform === 'darwin') {
    return { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 14, y: height / 2 - 7 } };
  }
  return {
    titleBarStyle: 'hidden',
    titleBarOverlay: { height, color: '#fdfbf7', symbolColor: '#1a1d1c' },
  };
}

export function fromPage(event, page, file) {
  return Boolean(
    page &&
    !page.isDestroyed() &&
    event.sender === page &&
    event.senderFrame &&
    event.senderFrame === page.mainFrame &&
    event.senderFrame.url === pathToFileURL(file).href,
  );
}

export function lockPage(page) {
  const block = (event) => event.preventDefault();
  page.on('will-navigate', block);
  page.on('will-redirect', block);
  page.setWindowOpenHandler(() => ({ action: 'deny' }));
}
