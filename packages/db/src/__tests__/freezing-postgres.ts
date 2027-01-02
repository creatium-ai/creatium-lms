import { once } from 'node:events';
import { connect, createServer, type AddressInfo, type Socket } from 'node:net';

export interface FreezingPostgres {
  url: string;
  /** From now on nothing gets through, and every connection stays open. */
  freeze: () => void;
  close: () => Promise<void>;
}

/** A way to a real Postgres that can stop answering without a word, as a server that hangs does. */
export async function openFreezingPostgres(realUrl: string): Promise<FreezingPostgres> {
  const real = new URL(realUrl);
  const open = new Set<Socket>();
  let frozen = false;
  const keep = (socket: Socket): Socket => {
    open.add(socket);
    socket.on('close', () => open.delete(socket));
    return socket.on('error', () => undefined);
  };
  const server = createServer((client) => {
    keep(client);
    if (!frozen) {
      const database = keep(connect(Number(real.port || 5432), real.hostname));
      client.pipe(database).pipe(client);
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const own = new URL(realUrl);
  own.hostname = '127.0.0.1';
  own.port = String((server.address() as AddressInfo).port);
  return {
    url: own.toString(),
    freeze: () => {
      frozen = true;
      open.forEach((socket) => socket.unpipe().pause());
    },
    close: async () => {
      open.forEach((socket) => socket.destroy());
      server.close();
      await once(server, 'close');
    },
  };
}
