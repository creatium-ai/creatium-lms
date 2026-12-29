// BrowserWindow owns the local UI. Only an explicitly attached view is an LMS.
const views = new WeakMap();
export function visiblePage(win, visible) {
  views.get(win)?.setVisible(visible);
}
export function pageOf(win) {
  return views.get(win)?.webContents ?? win.webContents;
}

export function navigateTo(win, url, options) {
  return (views.get(win)?.webContents ?? win).loadURL(url, options);
}

export function pageBounds(width, height, inset) {
  return { x: 0, y: inset, width, height: Math.max(0, height - inset) };
}

export function mount(win, view, quitting, quit) {
  views.set(win, view);
  const page = view.webContents;
  let inset = 48;
  const layout = () => {
    const { width, height } = win.getContentBounds();
    view.setBounds(pageBounds(width, height, inset));
  };
  layout();
  win.contentView.addChildView(view);
  win.on('resize', layout);
  page.on('enter-html-full-screen', () => {
    inset = 0;
    layout();
  });
  page.on('leave-html-full-screen', () => {
    inset = 48;
    layout();
  });
  forwardClose(win, page, quitting, quit);
}

function forwardClose(win, page, quitting, quit) {
  // BrowserWindow only asks its own renderer about beforeunload.
  win.on('close', (event) => {
    if (!page.isDestroyed()) {
      event.preventDefault();
      page.close({ waitForBeforeUnload: true });
    }
  });
  page.once('destroyed', () => {
    if (!win.isDestroyed()) {
      win.close();
      if (quitting()) {
        quit();
      }
    }
  });
  win.once('closed', () => {
    if (!page.isDestroyed()) {
      page.close();
    }
  });
}
