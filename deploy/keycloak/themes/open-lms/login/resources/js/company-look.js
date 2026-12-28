// Whoever came from a company's own sign-in page keeps its name, logo, colors and photo on every step
// here. The web app names the company in the address. Its look comes from the LMS itself, so an
// address can only choose among the companies there. Without this script the pages work the same.
const COMPANY = 'lms_company';
const WAITING = 'lms-company-waiting';
const PATIENCE_MS = 2000;
const HEX = /^#[0-9a-f]{6}$/i;

/** Remembered in this tab: only the first page has the company in its address. */
function companyHere() {
  const { pathname, search } = window.location;
  try {
    if (pathname.endsWith('/protocol/openid-connect/auth')) {
      sessionStorage.setItem(COMPANY, new URLSearchParams(search).get(COMPANY) ?? '');
    }
    return sessionStorage.getItem(COMPANY);
  } catch {
    // A browser that keeps nothing for a site.
    return new URLSearchParams(search).get(COMPANY);
  }
}

async function lookOf(company, web) {
  const path = `/learner-api/companies/${encodeURIComponent(company)}/look`;
  const response = await fetch(new URL(path, web), {
    credentials: 'omit',
    signal: AbortSignal.timeout(PATIENCE_MS),
  });
  return response.ok ? response.json() : null;
}

function paint({ colors, photo }, web) {
  const root = document.documentElement;
  const { main, accent, page } = colors ?? {};
  if ([main, accent, page].every((color) => HEX.test(color))) {
    root.classList.add('lms-company-colors');
    root.style.setProperty('--lms-teal', main);
    root.style.setProperty('--lms-link-hover', accent);
    root.style.setProperty('--lms-page', page);
  }
  if (photo) {
    root.classList.add('lms-company-photo');
    root.style.setProperty('--lms-photo', `url("${new URL(photo, web).href}")`);
  }
}

function nameIt({ name, line, logo }, web, installName) {
  const words = document.createElement('span');
  words.textContent = name;
  const parts = [words];
  if (logo) {
    const picture = document.createElement('img');
    picture.src = new URL(logo, web).href;
    picture.alt = name;
    // The logo says the name already.
    words.setAttribute('aria-hidden', 'true');
    parts.unshift(picture);
  }
  document.querySelector('#kc-header-wrapper b')?.replaceChildren(...parts);
  const lines = document.querySelectorAll('#kc-header-wrapper p');
  if (lines.length > 1) {
    lines[lines.length - 1].textContent = line;
  }
  if (installName) {
    document.title = document.title.replace(installName, () => name);
  }
}

// A late installation image must never replace a company's icon.
let companyIcon = false;
function setIcon(address, web, own, logo = false) {
  if (!address || address.includes('\\') || !/^(\/(?!\/)|https:\/\/)\S+$/.test(address)) {
    return;
  }
  let url;
  try {
    url = new URL(address, web || undefined);
  } catch {
    return;
  }
  const image = new Image();
  image.onload = () => {
    if (companyIcon && !own) {
      return;
    }
    const ratio = image.naturalWidth / image.naturalHeight;
    if (logo && !(ratio >= 0.8 && ratio <= 1.25)) {
      return;
    }
    companyIcon = own;
    const link = document.querySelector('link[rel~="icon"]') ?? document.createElement('link');
    link.rel = 'icon';
    link.removeAttribute('type');
    link.removeAttribute('sizes');
    link.href = url.href;
    if (!link.isConnected) {
      document.head.append(link);
    }
  };
  image.src = url.href;
}

async function showCompany(company) {
  const { url, name } = document.getElementById('lms-web')?.dataset ?? {};
  try {
    const look = url ? await lookOf(company, url) : null;
    if (look) {
      paint(look, url);
      nameIt(look, url, name);
      setIcon(look.icon || look.logo, url, true, !look.icon);
    }
  } catch {
    // Too slow, or not reachable: the install's own look stays.
  }
  document.documentElement.classList.remove(WAITING);
}

const company = companyHere();
if (company) {
  // So the install's own logo is not seen first.
  document.documentElement.classList.add(WAITING);
}
document.addEventListener('DOMContentLoaded', () => {
  const install = document.getElementById('lms-icon')?.dataset;
  const web = document.getElementById('lms-web')?.dataset.url ?? install?.url;
  setIcon(install?.icon?.trim(), web, false);
  return company ? showCompany(company) : undefined;
});
