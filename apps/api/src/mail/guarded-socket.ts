import { connect, isIP, type LookupFunction } from 'node:net';
import { type SMTPTransportOptions } from 'nodemailer';
import { typedNameLookup } from '../http/typed-name-lookup.js';
import { checkedLookup, mayCall, type AddressRules } from '../lti/tool-address.js';

type GetSocket = NonNullable<SMTPTransportOptions['getSocket']>;

const RULES: AddressRules = { allowThisMachine: false };
const bare = (host: string): string => host.replace(/^\[|\]$/g, '');

/** An address written as numbers is never looked up, so the form can refuse it at once. */
export function mayBeMailServer(host: string, rules = RULES): boolean {
  const name = bare(host).toLowerCase();
  return isIP(name) ? mayCall(name, rules) : name !== 'localhost' && !name.endsWith('.localhost');
}

/**
 * Opens the connection to a mail server that an admin typed in, with the address rules of the
 * learning tools: never this machine, and never where a cloud hands a server its passwords.
 * The name is checked by the lookup of the connection itself, so it cannot change in between.
 */
export function guardedSocket(rules = RULES, given?: LookupFunction): GetSocket {
  return ({ host = '', port, connectionTimeout = 0 }, done) => {
    // One reason for every failure: a refused address must not look different from a silent one.
    const failed = () => Object.assign(new Error('No connection'), { code: 'ESOCKET' });
    const name = bare(host);
    if (isIP(name) && !mayCall(name, rules)) {
      done(failed(), false);
      return;
    }
    const gone = new AbortController();
    const asker = { who: 'mail', signal: gone.signal };
    const lookup = given ?? checkedLookup(rules, typedNameLookup(asker));
    const connection = connect({ host: name, port: Number(port), lookup });
    const fail = () => {
      connection.destroy();
      gone.abort();
      done(failed(), false);
    };
    connection.once('error', fail);
    connection.setTimeout(connectionTimeout, fail);
    connection.once('connect', () => {
      connection.setTimeout(0);
      connection.off('timeout', fail);
      connection.off('error', fail);
      done(null, { connection });
    });
  };
}
