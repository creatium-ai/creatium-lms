import { restore, upgrade } from './restore.mjs';
import { randomUUID } from 'node:crypto';
import { openSettings } from '../settings-file.mjs';

export function newSite(address) {
  return { address, partition: randomUUID(), alarms: [] };
}

export function openStore(file, warn = () => {}) {
  const { data, save, backup, readOnly = false } = openSettings(file, restore, upgrade);
  let warned = false;
  function remember() {
    if (readOnly) {
      return;
    }
    try {
      save(data);
    } catch {
      if (!warned) {
        warned = true;
        warn();
      }
    }
  }
  function queueRemoval(site) {
    const sites = data.sites.filter((entry) => entry !== site);
    const active = data.active === site.address ? undefined : data.active;
    const pendingDeletion = [...(data.pendingDeletion ?? []), site.partition];
    save({ ...data, sites, active, pendingDeletion });
    data.sites.splice(data.sites.indexOf(site), 1);
    Object.assign(data, { active, pendingDeletion });
  }
  return {
    data,
    recovered: Boolean(backup),
    backup,
    readOnly,
    commit: () => save(data),
    remember,
    queueRemoval,
  };
}

export async function clearPartition(store, id, session) {
  await session.closeAllConnections();
  await session.clearData();
  await session.clearAuthCache();
  const remaining = store.data.pendingDeletion.filter((entry) => entry !== id);
  store.data.pendingDeletion = remaining.length ? remaining : undefined;
  store.commit();
}
