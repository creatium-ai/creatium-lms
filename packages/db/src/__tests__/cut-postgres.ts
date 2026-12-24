import { once } from 'node:events';
import { createServer, type AddressInfo, type Socket } from 'node:net';

const message = (type: string, body = Buffer.alloc(0)): Buffer => {
  const length = Buffer.alloc(4);
  length.writeInt32BE(body.length + 4);
  return Buffer.concat([Buffer.from(type), length, body]);
};
const SIGNED_IN = message('R', Buffer.alloc(4));
const READY = message('Z', Buffer.from('I'));
const DONE = message('C', Buffer.from('DONE\0'));
const PREPARED = Buffer.concat([message('1'), message('2'), message('n')]);

export interface CutPostgres {
  url: string;
  /** From now on a connection is cut as this statement arrives, before any answer. */
  cutAt: (statement: string | null) => void;
  /** Cuts every connection that is open. */
  cutAll: () => void;
  close: () => Promise<void>;
}

/** Calls back with each whole message of one connection; the first has no type. */
function readMessages(socket: Socket, take: (type: string, body: string) => void): void {
  let unread = Buffer.alloc(0);
  let start = 0;
  socket.on('data', (chunk: Buffer) => {
    unread = Buffer.concat([unread, chunk]);
    while (unread.length >= start + 4 && unread.length >= start + unread.readInt32BE(start)) {
      const end = start + unread.readInt32BE(start);
      take(unread.toString('utf8', 0, start), unread.toString('utf8', start + 4, end));
      unread = unread.subarray(end);
      start = 1;
    }
  });
}

/**
 * Says yes to every statement, as Postgres does, and holds no data. It can cut a connection at an
 * exact statement, which a real server cannot be told to do.
 */
export async function openCutPostgres(): Promise<CutPostgres> {
  const open = new Set<Socket>();
  let cut: string | null = null;
  const server = createServer((socket) => {
    open.add(socket);
    socket.on('close', () => open.delete(socket));
    socket.on('error', () => undefined);
    readMessages(socket, (type, body) => {
      if (cut !== null && (type === 'Q' || type === 'P') && body.includes(cut)) {
        socket.destroy();
      } else if (type === '') {
        socket.write(Buffer.concat([SIGNED_IN, READY]));
      } else if (type === 'Q') {
        socket.write(Buffer.concat([DONE, READY]));
      } else if (type === 'S') {
        socket.write(Buffer.concat([PREPARED, DONE, READY]));
      }
    });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  const cutAll = (): void => open.forEach((socket) => socket.destroy());
  return {
    url: `postgres://lms:not-a-password@127.0.0.1:${port}/lms`,
    cutAt: (statement) => {
      cut = statement;
    },
    cutAll,
    close: async () => {
      cutAll();
      server.close();
      await once(server, 'close');
    },
  };
}
