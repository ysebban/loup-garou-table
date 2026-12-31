import { createServer } from 'node:http';
import type { RoomRepository } from '../room/room.repository.ts';

/** Port interne du cluster, sans route Traefik. La même image laisse les tables ouvertes. */
export function rolloutServer(rooms: RoomRepository, current: string) {
  return createServer((req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const target = req.url?.match(/^\/prepare\/(sha256:[0-9a-f]{64})$/)?.[1];
    if (req.method !== 'POST' || !target) return void res.writeHead(404).end();
    const ready = target === current || rooms.prepareRollout();
    res.writeHead(ready ? 204 : 409).end();
  });
}
