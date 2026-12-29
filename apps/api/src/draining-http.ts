import { createServer, type RequestListener, type Server, type ServerResponse } from 'node:http';
import type { Socket } from 'node:net';

export interface DrainingHttp {
  server: Server;
  startDraining: () => void;
}

type PendingAnswers = Map<Socket, Set<ServerResponse>>;

/** A disconnected socket may have queued responses whose own close events have not run. */
function forgetClosedConnections(server: Server, pending: PendingAnswers): void {
  server.on('connection', (socket) => {
    socket.once('close', () => {
      pending.get(socket)?.clear();
      pending.delete(socket);
    });
  });
}

/** Lets accepted requests finish and stops admitting work on existing sockets. */
export function drainingHttp(handle: RequestListener): DrainingHttp {
  const pending: PendingAnswers = new Map();
  let draining = false;
  const server = createServer((request, response) => {
    const { socket } = request;
    const answers = pending.get(socket);
    if (draining) {
      if (!answers) {
        socket.end();
      }
      return;
    }
    const admitted = answers ?? new Set<ServerResponse>();
    admitted.add(response);
    pending.set(socket, admitted);
    const finished = () => {
      if (admitted.delete(response) && admitted.size === 0) {
        pending.delete(socket);
        if (draining) {
          socket.end();
        }
      }
    };
    response.once('finish', finished);
    response.once('close', finished);
    handle(request, response);
  });
  forgetClosedConnections(server, pending);
  const startDraining = () => {
    draining = true;
    for (const answers of pending.values()) {
      // Closing an earlier response would drop accepted requests behind it.
      const last = Array.from(answers).at(-1);
      if (last && !last.headersSent) {
        last.setHeader('Connection', 'close');
      }
    }
  };
  return { server, startDraining };
}
