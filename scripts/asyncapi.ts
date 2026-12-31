// Génère contracts/*.json depuis les schémas. `--check` échoue si un fichier n'est pas à jour.
import { readFileSync, writeFileSync } from 'node:fs';
import * as channels from '../src/channels.ts';
import { PROTOCOL } from '../src/shared/protocol.ts';
import type { TSchema } from '../src/shared/schema.ts';

type Catalog = Record<string, TSchema>;
interface Channel { address: string; description: string; receive: Catalog; send: Catalog }

export function asyncapi(title: string, list: Record<string, Channel>) {
  const messages: Record<string, unknown> = {};
  const outChannels: Record<string, unknown> = {};
  const operations: Record<string, unknown> = {};
  for (const [name, channel] of Object.entries(list)) {
    const all = { ...channel.receive, ...channel.send };
    for (const [id, payload] of Object.entries(all)) {
      messages[id] = { name: id, contentType: 'application/json', payload };
    }
    outChannels[name] = {
      address: channel.address,
      description: channel.description,
      messages: Object.fromEntries(Object.keys(all).map((id) => [id, { $ref: `#/components/messages/${id}` }])),
    };
    for (const action of ['receive', 'send'] as const) {
      operations[`${name}.${action}`] = {
        action,
        channel: { $ref: `#/channels/${name}` },
        messages: Object.keys(channel[action]).map((id) => ({ $ref: `#/channels/${name}/messages/${id}` })),
      };
    }
  }
  return {
    asyncapi: '3.1.0',
    info: {
      title,
      version: `${PROTOCOL}.0.0`,
      description: 'Document généré par scripts/asyncapi.ts. Point de vue du serveur : receive = client vers serveur.',
    },
    defaultContentType: 'application/json',
    channels: outChannels,
    operations,
    components: { messages },
  };
}

export const documents: Record<string, object> = {
  'asyncapi.json': asyncapi('Loup-Garou', {
    tablet: {
      address: '/', description: 'Connexion liée à une table par la clé de sa tablette.',
      receive: channels.fromTablet, send: channels.toTablet,
    },
    player: {
      address: '/', description: 'Connexion liée à une place par le jeton du joueur.',
      receive: channels.fromPlayer, send: channels.toPlayer,
    },
  }),
};

export const render = (document: object) => `${JSON.stringify(document, null, 2)}\n`;
export const contractFile = (name: string) => new URL(`../contracts/${name}`, import.meta.url);

if (import.meta.main) {
  for (const [name, document] of Object.entries(documents)) {
    if (!process.argv.includes('--check')) writeFileSync(contractFile(name), render(document));
    else if (readFileSync(contractFile(name), 'utf8') !== render(document)) {
      console.error(`${name} n'est pas à jour. Lancer npm run contracts.`);
      process.exitCode = 1;
    }
  }
}
