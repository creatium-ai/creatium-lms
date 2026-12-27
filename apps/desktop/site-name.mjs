import { URL } from 'node:url';

// The learner web app sets "<page> · <company>" in tabTitle(). Read only the suffix.
// Never display an address, arbitrary page title, or a name from a different origin.
export function siteName(title, url, address) {
  try {
    if (new URL(url).origin !== new URL(address).origin) {
      return;
    }
  } catch {
    return;
  }
  if (typeof title !== 'string' || !title.includes(' · ')) {
    return;
  }
  const name = title.split(' · ').at(-1).trim();
  if (name && name.length <= 100 && !/[\p{Cc}\p{Cf}]|:\/\/|^www\.|@/iu.test(name)) {
    return name;
  }
}

export function watchName(win, site) {
  const page = win.webContents;
  const changed = () => {
    site.label = siteName(page.getTitle(), page.getURL(), site.data.address) ?? 'Your LMS';
  };
  page.on('did-finish-load', changed);
  page.on('page-title-updated', changed);
  changed();
}
