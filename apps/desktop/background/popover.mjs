import { screen } from 'electron';
import { place } from './tray.mjs';

export function popupBounds(area, anchor, size) {
  const width = Math.min(380, area.width);
  const height = Math.min(size, area.height - 16);
  const x = anchor.x + anchor.width - width - 8;
  return {
    width,
    height,
    x: Math.max(area.x, Math.min(x, area.x + area.width - width)),
    y: Math.max(area.y, Math.min(anchor.y + 48, area.y + area.height - height - 8)),
  };
}

export function position(win, host, height) {
  if (!win || win.isDestroyed() || !Number.isFinite(height)) {
    return;
  }
  const anchor = host.anchor;
  const area = screen.getDisplayNearestPoint(anchor ?? screen.getCursorScreenPoint()).workArea;
  const bounds = popupBounds(area, anchor ?? area, Math.max(90, Math.ceil(height)));
  if (!win.isFocusable()) {
    win.setSize(bounds.width, bounds.height);
    return;
  }
  if (anchor) {
    win.setBounds(bounds);
  } else {
    win.setSize(bounds.width, bounds.height);
    place(win, host.trayBounds);
  }
}

export function popover(width = 380) {
  return {
    width,
    height: 180,
    minWidth: 180,
    minHeight: 80,
    frame: false,
    transparent: true,
    skipTaskbar: true,
    resizable: false,
    backgroundColor: '#00000000',
  };
}
