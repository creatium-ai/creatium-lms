import { randomUUID } from 'node:crypto';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { siteAddress } from '../address.mjs';
import { validId } from './reader.mjs';

export function newSite(address) {
  return { address, partition: randomUUID(), alarms: [] };
}

function validSite(site) {
  return (
    validId(site?.partition) &&
    siteAddress(site.address) === site.address &&
    Boolean(site.address) &&
    (!site.id || validId(site.id))
  );
}

export function openStore(file) {
  let previous;
  if (file) {
    try {
      previous = readFileSync(file, 'utf8');
    } catch (error) {
      if (error.code !== 'ENOENT') {
        throw error;
      }
    }
  }
  const data = JSON.parse(previous ?? '{"sites":[]}');
  data.sites = data.sites.filter(validSite);
  return {
    data,
    commit() {
      if (!file) {
        return;
      }
      const json = JSON.stringify(data);
      if (json !== previous) {
        writeFileSync(file + '.tmp', json, { mode: 0o600 });
        renameSync(file + '.tmp', file);
        previous = json;
      }
    },
  };
}
