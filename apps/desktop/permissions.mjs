import { URL } from 'node:url';
import { webUrl } from './address.mjs';
import { delegated, fullscreen, requester, requestFullscreen } from './permissions/frames.mjs';

const devices = { audio: 'microphone', video: 'camera' };

/** @returns {import('electron').MessageBoxOptions} */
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
    message: 'Allow this site to use your ' + device + '?',
    detail: address,
    buttons,
    defaultId: 0,
    cancelId: editing ? 3 : 0,
  };
}

function answers(site, tool) {
  return tool ? site.toolDevices?.[tool] : site.devices;
}

export function saveAnswer(site, device, response, commit, tool) {
  if (![0, 1, 2].includes(response)) {
    return;
  }
  const key = tool ? 'toolDevices' : 'devices';
  const previous = site[key];
  const choices = { ...answers(site, tool), [device]: [false, true, undefined][response] };
  site[key] = tool ? { ...previous, [tool]: choices } : choices;
  try {
    commit();
  } catch (error) {
    site[key] = previous;
    throw error;
  }
}

async function allowDevice(site, device, actions, context) {
  const { tool, current, sender } = context;
  if (answers(site, tool)?.[device] === undefined) {
    const question = deviceQuestion(tool ?? site.address, device);
    const { response } = await actions.ask(question, sender);
    if (!current() || answers(site, tool)?.[device] !== undefined) {
      return false;
    }
    saveAnswer(site, device, response, actions.commit, tool);
  }
  return answers(site, tool)?.[device] === true && actions.system(device);
}

async function allowDevices(site, requested, actions, context) {
  for (const device of requested) {
    if (!context.current() || !(await allowDevice(site, device, actions, context))) {
      return false;
    }
  }
  return (
    context.current() && requested.every((device) => answers(site, context.tool)[device] === true)
  );
}

function requestingTool(scope, frame) {
  return scope.lesson || frame.origin !== scope.origin ? frame.origin : undefined;
}

function mediaCheck(windows, site, actions, approved) {
  return (sender, permission, source, details) => {
    const scope = windows.get(sender);
    if (!scope || permission !== 'media' || !Object.hasOwn(devices, details.mediaType)) {
      return false;
    }
    const frame = mediaFrame(sender, scope, details);
    const device = devices[details.mediaType];
    if (!frame || frame.origin !== webUrl(source)?.origin || !actions.granted(device)) {
      return false;
    }
    return (
      approvedDevice(sender, frame, approved, device) &&
      answers(site, requestingTool(scope, frame))?.[device] === true
    );
  };
}

function approvedDevice(sender, frame, approved, device) {
  return frame === sender.mainFrame || approved.get(frame)?.has(device) === true;
}

function mediaFrame(sender, scope, details) {
  if (scope.lesson && !details.isMainFrame) {
    return null;
  }
  const frame = requester(sender, scope.lesson ? scope.tool : scope.origin, details);
  return frame && (details.isMainFrame || frame.parent === sender.mainFrame) ? frame : null;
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

function permissionWindows(page, origin) {
  const windows = new WeakMap();
  windows.set(page, { origin, activated: fullscreen(page) });
  page.on('did-create-window', ({ webContents: child }) => {
    const scope = { lesson: true, activated: fullscreen(child) };
    windows.set(child, scope);
    function rememberTool(url) {
      const target = webUrl(url);
      if (target?.protocol === 'https:' && target.origin !== origin) {
        scope.tool ??= target.origin;
      }
    }
    child.on('will-navigate', (event) => rememberTool(event.url));
    child.on('will-redirect', (event) => {
      if (event.isMainFrame) {
        rememberTool(event.url);
      }
    });
    child.on('did-navigate', (_event, url) => {
      rememberTool(url);
      scope.origin = webUrl(url)?.origin;
    });
  });
  return windows;
}

export function lessonPermissions(page, site, actions) {
  const windows = permissionWindows(page, new URL(site.address).origin);
  const approved = new WeakMap();
  let pending = Promise.resolve();
  page.session.setPermissionCheckHandler(mediaCheck(windows, site, actions, approved));
  page.session.setPermissionRequestHandler((sender, permission, respond, details) => {
    const scope = windows.get(sender);
    if (!scope) {
      return respond(false);
    }
    if (permission === 'fullscreen') {
      return requestFullscreen(sender, scope, details).then(respond, () => respond(false));
    }
    const requested = requestedDevices(permission, details.mediaTypes);
    const frame = requested && mediaFrame(sender, scope, details);
    if (!frame) {
      return respond(false);
    }
    const current = () => mediaFrame(sender, scope, details) === frame;
    const context = { sender, current, tool: requestingTool(scope, frame) };
    pending = pending
      .then(async () => {
        if (!current() || !(await delegated(sender, frame, requested))) {
          return false;
        }
        if (!(await allowDevices(site, requested, actions, context))) {
          return false;
        }
        if (!(await delegated(sender, frame, requested)) || !current()) {
          return false;
        }
        approved.set(frame, new Set([...(approved.get(frame) ?? []), ...requested]));
        return true;
      })
      .then(respond, () => respond(false));
  });
}
