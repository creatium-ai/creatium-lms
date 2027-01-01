import { webUrl } from './address.ts';
import { alertBridge, onCompany, type Inject } from './alertBridge.ts';
import { Registration, signedIn, type Device } from './registration.ts';
import { signOut } from './verify.ts';

function signOutPost(target: URL, from?: string) {
  return target.pathname === '/auth/sign-out' && webUrl(from ?? '')?.origin === target.origin;
}

// Hold the navigation while the old session can still remove its device.
function departure(address: string, inject: Inject, leave: () => Promise<unknown> | undefined) {
  const { origin } = new URL(address);
  return (url: string, from?: string) => {
    const target = webUrl(url);
    if (target?.origin !== origin) {
      return false;
    }
    const logout = signOutPost(target, from);
    const switching = !from && target.pathname === '/account/lms/open';
    if (!logout && !switching) {
      return false;
    }
    const done = leave();
    if (done) {
      const resume = logout ? signOut({ address }) : navigate(origin, target.href);
      void done.then(() => inject(resume));
    }
    return !!done;
  };
}

function navigate(origin: string, url: string) {
  return onCompany(origin, `location.assign(${JSON.stringify(url)});`);
}

// Every company has its inbox at this address. The open session says which company it is.
function openNotifications(origin: string, inject: Inject) {
  inject(navigate(origin, origin + '/learner/notifications'));
  return true;
}

function companyPage(address: string, inject: Inject, device: Device) {
  const { origin } = new URL(address);
  const bridge = alertBridge(origin, inject, device.id);
  const entry = new Registration(device, bridge);
  let page: URL | undefined;
  let visible = false;
  let leaving: Promise<unknown> | undefined;
  function pause() {
    visible = false;
    if (!leaving) {
      entry.pause();
    }
  }
  function leave() {
    visible = false;
    if (page && !leaving) {
      const removal = entry.remove(page);
      leaving = removal
        ?.catch(() => {})
        .finally(() => {
          leaving = undefined;
        });
    }
    return leaving;
  }
  function show(url: URL) {
    if (url.origin !== origin || !signedIn(url)) {
      entry.signedOut();
    }
    if (url.origin === origin) {
      visible = true;
      page = url;
      entry.start(url);
    }
  }
  // Before that, the page may be the company's own sign-in.
  const tap = () => visible && !!page && signedIn(page) && openNotifications(origin, inject);
  const intercept = departure(address, inject, leave);
  const change = (token: string) => entry.change(token, visible ? page : undefined);
  return { origin, show, pause, leave, tap, change, intercept, answer: bridge.answer };
}

export function alerts(device: Device) {
  let active: ReturnType<typeof companyPage> | undefined;
  let tapped = false;
  function page(address: string, inject: Inject) {
    const view = companyPage(address, inject, device);
    function show(url: string) {
      const location = webUrl(url);
      if (!location) {
        return;
      }
      view.show(location);
      if (location.origin === view.origin) {
        active = view;
        if (tapped) {
          tapped = !view.tap();
        }
      }
    }
    return { ...view, show };
  }
  function leave() {
    if (active) {
      return active.leave();
    }
    // No page was ready since the app started, but this phone may be registered from before.
    void device.forget().catch(() => {});
  }
  return {
    page,
    leave,
    change: (token: string) => active?.change(token),
    tap: () => {
      tapped = !active?.tap();
    },
  };
}

export type Alerts = ReturnType<typeof alerts>;
