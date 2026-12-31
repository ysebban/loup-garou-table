import type { IncomingMessage, RequestListener } from 'node:http';
import type { StaticRepository } from './static.repository.ts';

/** Rend le fichier demandé, ou une redirection, ou null si l'adresse n'existe pas. */
export type Pages = (url: URL) => string | { redirect: string } | null;

export interface HttpDeps {
  files: StaticRepository;
  pages: Pages;
  health: () => object;
  /** En-têtes ajoutés par les tests pour reproduire ceux de Traefik. */
  headers: Record<string, string>;
}

const parse = (request: IncomingMessage): URL | null => {
  try { return new URL(request.url ?? '/', 'http://table'); } catch { return null; }
};

export function httpHandler({ files, pages, health, headers }: HttpDeps): RequestListener {
  return async (request, response) => {
    const url = parse(request);
    if (url?.pathname === '/health') {
      response.writeHead(200, { ...headers, 'content-type': 'application/json' }).end(JSON.stringify(health()));
      return;
    }
    const page = url && pages(url);
    if (page && typeof page === 'object') {
      response.writeHead(308, { ...headers, location: page.redirect }).end();
      return;
    }
    const file = page ? files.get(page) : undefined;
    if (!file) {
      response.writeHead(404, headers).end('404');
      return;
    }
    try {
      const body = await file.read();
      response.writeHead(200, { ...headers, 'content-type': file.type, 'cache-control': file.cache }).end(body);
    } catch { response.writeHead(500, headers).end('500'); }
  };
}
