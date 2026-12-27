import { URL } from 'node:url';
import { destination, webUrl } from './address.mjs';

const devices = { audio: 'microphone', video: 'camera' };

export function deviceQuestion(address, device, editing = false) {
  if (!Object.values(devices).includes(device)) {
    throw new Error('Unknown device');
  }
  const buttons = ["Don't allow", 'Allow'];
  if (editing) {
    buttons.push('Ask next time', 'Cancel');
  }
  return {
    type: 'question',
    message: 'Allow this LMS to use your ' + device + '?',
    detail: address,
    buttons,
    defaultId: 0,
    cancelId: editing ? 3 : 0,
  };
}

export function saveAnswer(site, device, response, commit) {
  if (response === 3) {
    return;
  }
  const previous = site.devices;
  site.devices = { ...previous, [device]: [false, true, undefined][response] };
  try {
    commit();
  } catch (error) {
    site.devices = previous;
    throw error;
  }
}

function requester(page, origin, details) {
  if (page.isDestroyed() || page.mainFrame.origin !== origin) {
    return null;
  }
  if (details.embeddingOrigin && destination(origin, details.embeddingOrigin) !== 'inside') {
    return null;
  }
  const url = webUrl(details.requestingUrl);
  if (
    !url ||
    (details.securityOrigin && destination(url.origin, details.securityOrigin) !== 'inside')
  ) {
    return null;
  }
  const frames = details.isMainFrame ? [page.mainFrame] : page.mainFrame.frames;
  const matches = frames.filter(
    (frame) => frame.origin === url.origin && frame.url === details.requestingUrl,
  );
  return matches.length === 1 ? matches[0] : null;
}

// Read Chromium's effective iframe policy in the LMS document's isolated world.
async function delegated(page, frame, features) {
  if (frame === page.mainFrame) {
    return true;
  }
  const code = `(() => {
    const frames = [...document.querySelectorAll('iframe')];
    const matches = frames.length === 1 ? frames :
      frames.filter(frame => frame.src === ${JSON.stringify(frame.url)});
    return matches.length > 0 && matches.every(frame =>
      ${JSON.stringify(features)}.every(feature =>
        frame.featurePolicy.allowsFeature(feature, ${JSON.stringify(frame.origin)})
      )
    );
  })()`;
  return page.executeJavaScriptInIsolatedWorld(1, [{ code }]);
}

// A focused lesson can receive Escape directly, without a window key event.
function listenForEscape(frame) {
  const code = `(() => {
    function escape(event) {
      if (event.key === 'Escape' && document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      }
    }
    document.addEventListener('keydown', escape, true);
    document.addEventListener('fullscreenchange', function changed() {
      if (!document.fullscreenElement) {
        document.removeEventListener('keydown', escape, true);
        document.removeEventListener('fullscreenchange', changed);
      }
    });
  })()`;
  void frame.executeJavaScript(code).catch(() => {});
}

function fullscreen(page) {
  let until = 0;
  const reset = () => (until = 0);
  page.on('before-mouse-event', (_event, mouse) => {
    if (mouse.type === 'mouseUp' && mouse.button === 'left') {
      until = Date.now() + 1000;
    }
  });
  page.on('blur', reset);
  page.on('did-start-navigation', reset);
  page.on('enter-html-full-screen', () => listenForEscape(page.focusedFrame ?? page.mainFrame));
  page.on('before-input-event', (_event, input) => {
    if (input.type === 'keyDown' && input.key === 'Escape') {
      reset();
      const code = 'if (document.fullscreenElement) document.exitFullscreen()';
      void page.executeJavaScriptInIsolatedWorld(1, [{ code }]).catch(() => {});
    }
  });
  return () => {
    const clicked = Date.now() < until;
    reset();
    return clicked;
  };
}

async function allowDevice(site, device, actions, current) {
  if (site.devices?.[device] === undefined) {
    const { response } = await actions.ask(deviceQuestion(site.address, device));
    if (!current() || site.devices?.[device] !== undefined) {
      return false;
    }
    saveAnswer(site, device, response, actions.commit);
  }
  return site.devices?.[device] === true && actions.system(device);
}

async function allowDevices(site, requested, actions, current) {
  for (const device of requested) {
    if (!current() || !(await allowDevice(site, device, actions, current))) {
      return false;
    }
  }
  return current() && requested.every((device) => site.devices[device] === true);
}

function mediaCheck(page, site, actions, approved) {
  const origin = new URL(site.address).origin;
  const permitted = (frame, device) => frame === page.mainFrame || approved.get(frame)?.has(device);
  return (sender, permission, source, details) => {
    if (sender !== page || permission !== 'media' || !Object.hasOwn(devices, details.mediaType)) {
      return false;
    }
    const frame = requester(page, origin, details);
    const device = devices[details.mediaType];
    if (!frame || frame.origin !== webUrl(source)?.origin) {
      return false;
    }
    return Boolean(
      permitted(frame, device) && site.devices?.[device] === true && actions.granted(device),
    );
  };
}

function requestedDevices(permission, types) {
  if (
    permission !== 'media' ||
    !Array.isArray(types) ||
    !types.length ||
    !types.every((type) => Object.hasOwn(devices, type))
  ) {
    return null;
  }
  return types.map((type) => devices[type]);
}

export function lessonPermissions(page, site, actions) {
  const origin = new URL(site.address).origin;
  const clicked = fullscreen(page);
  const approved = new WeakMap();
  let pending = Promise.resolve();
  page.session.setPermissionCheckHandler(mediaCheck(page, site, actions, approved));
  page.session.setPermissionRequestHandler((sender, permission, respond, details) => {
    const frame = sender === page && requester(page, origin, details);
    if (!frame) {
      return respond(false);
    }
    const current = () => requester(page, origin, details) === frame;
    if (permission === 'fullscreen' && clicked()) {
      return delegated(page, frame, ['fullscreen']).then(
        (allowed) => respond(allowed && current()),
        () => respond(false),
      );
    }
    const requested = requestedDevices(permission, details.mediaTypes);
    if (!requested) {
      return respond(false);
    }
    pending = pending
      .then(async () => {
        if (!current() || !(await delegated(page, frame, requested))) {
          return false;
        }
        if (!(await allowDevices(site, requested, actions, current))) {
          return false;
        }
        if (!(await delegated(page, frame, requested)) || !current()) {
          return false;
        }
        approved.set(frame, new Set([...(approved.get(frame) ?? []), ...requested]));
        return true;
      })
      .then(respond, () => respond(false));
  });
}
