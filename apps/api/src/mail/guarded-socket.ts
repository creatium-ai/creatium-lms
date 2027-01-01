import { connect, isIP } from 'node:net';
import { type SMTPTransportOptions } from 'nodemailer';
import {
  bareHost,
  checkedLookup,
  mayBeNamed,
  mayCall,
  type AddressRules,
} from '../lti/tool-address.js';

type GetSocket = NonNullable<SMTPTransportOptions['getSocket']>;

const RULES: AddressRules = { allowThisMachine: false };

/** What the form can refuse at once. */
export const mayBeMailServer = (host: string, rules = RULES): boolean => mayBeNamed(host, rules);

/**
 * Opens the connection to a mail server that an admin typed in, with the address rules of the
 * learning tools: never this machine, and never where a cloud hands a server its passwords.
 * The name is checked by the lookup of the connection itself, so it cannot change in between.
 */
export function guardedSocket(rules = RULES, lookup = checkedLookup(rules)): GetSocket {
  return ({ host = '', port, connectionTimeout = 0 }, done) => {
    // One reason for every failure: a refused address must not look different from a silent one.
    const failed = () => Object.assign(new Error('No connection'), { code: 'ESOCKET' });
    const name = bareHost(host);
    if (isIP(name) && !mayCall(name, rules)) {
      done(failed(), false);
      return;
    }
    const connection = connect({ host: name, port: Number(port), lookup });
    const fail = () => {
      connection.destroy();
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
