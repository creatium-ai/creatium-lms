import { type lookup } from 'node:dns';
import { request as requestHttp, type ClientRequest, type RequestOptions } from 'node:http';
import { request as requestHttps } from 'node:https';
import { isIP } from 'node:net';
import {
  AddressNotAllowed,
  bareHost,
  checkedLookup,
  mayCall,
  type AddressRules,
} from './tool-address.js';

export type Resolve = typeof lookup;

/**
 * Starts a request to an address an admin typed in. The rules are checked by the lookup of the
 * connection itself. Throws when the address is written as numbers and may not be called.
 */
export function guardedRequest(
  url: URL,
  rules: AddressRules,
  options: RequestOptions,
  resolve?: Resolve,
): ClientRequest {
  const host = bareHost(url.hostname);
  // An address written as numbers is never looked up.
  if (isIP(host) && !mayCall(host, rules)) {
    throw new AddressNotAllowed();
  }
  const send = url.protocol === 'https:' ? requestHttps : requestHttp;
  return send(url, { ...options, lookup: checkedLookup(rules, resolve) });
}
