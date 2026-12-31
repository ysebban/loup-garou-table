import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Client, readyAll, seat, serve, setup, temporary, V } from '../../tests/support/client.ts';
import { LINE_IDS, NAMED, VOICE } from './narration.lines.ts';
import { NameRepository } from './names.repository.ts';
import { NarrationRepository } from './narration.repository.ts';
import { voiceClient } from './voice.client.ts';

const shipped = fileURLToPath(new URL('../../narration', import.meta.url));

describe('Narration', () => {
  it('la banque livrée est complète, dans la seule voix du jeu', () => {
    const logs: string[] = [];
    const bank = NarrationRepository.load(shipped, (...d) => logs.push(d.join(' ')))!;
    assert.match(logs.join(), /Banque complète/);
    for (const id of LINE_IDS) {
      const take = readFileSync(join(shipped, VOICE, `${id}.m4a`)).toString('base64');
      assert.deepEqual(bank.clips([id]).map((clip) => clip.split(',')[1]), [take], id);
    }
  });

  it('banque partielle : fichier vide ou lien ignoré, annonce entière ou rien', () => {
    const directory = temporary();
    const [first, second, third] = LINE_IDS as unknown as [typeof LINE_IDS[number], typeof LINE_IDS[number], typeof LINE_IDS[number]];
    writeFileSync(join(directory, `${first}.mp3`), 'son');
    writeFileSync(join(directory, `${second}.mp3`), '');
    symlinkSync(join(shipped, VOICE, 'cards.m4a'), join(directory, `${third}.m4a`));
    const logs: string[] = [];
    const bank = NarrationRepository.load(directory, (...d) => logs.push(d.join(' ')))!;
    assert.deepEqual(bank.clips([first]), ['data:audio/mpeg;base64,c29u']);
    assert.deepEqual(bank.clips([first, second]), []);
    assert.deepEqual(bank.clips([third]), []);
    mkdirSync(join(directory, VOICE));
    writeFileSync(join(directory, VOICE, `${first}.mp3`), 'voix');
    const own = NarrationRepository.load(directory, () => {})!;
    assert.deepEqual(own.clips([first]), ['data:audio/mpeg;base64,dm9peA=='], 'le dossier de la voix passe avant la racine');
    assert.ok(!logs.join().includes(directory), 'le journal ne cite pas de chemin privé');
    assert.equal(NarrationRepository.load(join(directory, 'absent'), () => {}), null);
  });

  it('la tablette teste la voix dans le salon, avec ou sans banque ; une demande tardive reste muette', async (t) => {
    for (const [narrationDirs, clips] of [[['/absent', shipped], 1], [[], 0]] as const) {
      const { port } = await serve(t, { narrationDirs: [...narrationDirs] });
      const tablet = await Client.open(port, 'tablet');
      await tablet.ok({ t: 'create', ...V, config: setup }, 'display');
      const { turn } = await tablet.table('LOBBY');
      assert.equal((await tablet.ok({ t: 'narrate', turn }, 'narration')).clips.length, clips);
      const from = tablet.messages.length;
      tablet.send({ t: 'narrate', turn: turn + 1 });
      await tablet.ok({ t: 'ping' }, 'pong');
      assert.ok(!tablet.messages.slice(from).some((m) => m.t === 'narration'));
    }
  });
});

/** Prise reconnaissable, au bon format. */
const take = (text: string) => `data:audio/mp4;base64,${Buffer.from(text).toString('base64')}`;
const said = (clip: string) => Buffer.from(clip.split(',')[1]!, 'base64').toString();

describe('Prénoms', () => {
  it('une phrase à la fois, jamais deux fois la même ; un échec se retente et ne bloque pas les autres', async () => {
    const asked: string[] = [];
    let together = 0;
    let broken = 'Ana';
    const names = new NameRepository(async (text) => {
      assert.equal(++together, 1);
      asked.push(text);
      await new Promise((resolve) => setTimeout(resolve, 1));
      together--;
      if (text.includes(broken)) throw new Error('panne');
      return take(text);
    });
    const [ana, bob, again] = await Promise.all([names.prepare('Ana'), names.prepare('Bob'), names.prepare('Bob')]);
    assert.deepEqual([ana, bob, again], [null, take(NAMED.mayor('Bob')), bob]);
    assert.equal(names.takes('outOne', ['Bob', 'Ana']), null, 'tous les prénoms, ou aucun');
    assert.equal(names.takes('outOne', []), null);
    broken = 'personne';
    assert.equal(await names.prepare('Ana'), take(NAMED.mayor('Ana')));
    await names.prepare('Cléo'); // Arrivée après : les phrases d'Ana sont donc finies.
    assert.equal(asked.filter((text) => text.includes('Bob')).length, 2);
    assert.deepEqual(names.takes('outOne', ['Bob', 'Ana']), ['Bob', 'Ana'].map((name) => take(NAMED.outOne(name))));
  });

  it('la mémoire et la file sont bornées', async () => {
    const names = new NameRepository(async (text) => take(text));
    assert.equal((await Promise.all(Array.from({ length: 80 }, (_, i) => names.prepare(`N${i}`)))).filter((clip) => clip === null).length, 20);
    for (let i = 0; i < 250; i++) await names.prepare(`M${i}`);
    assert.equal(names.takes('mayor', ['N0']), null);
    assert.ok(names.takes('mayor', ['M249']));
  });

  it('en jeu : le maire et les morts sont nommés, avec la prononciation corrigée ; sans la voix, la prise enregistrée', async (t) => {
    for (const works of [true, false]) {
      const { app, port } = await serve(t, { narrationDirs: [shipped], pace: 1, speak: async (text) => (works ? take(text) : null) });
      const { tablet, phones } = await seat(port, { ...setup, electMayor: true });
      if (works) {
        const heard = await phones[1]!.wait((m) => m.t === 'name_take');
        assert.deepEqual([heard.spoken, said(heard.clip)], ['Nom1', NAMED.mayor('Nom1')]);
        assert.deepEqual(await phones[1]!.ok({ t: 'say', spoken: ' <Nome> un ' }, 'name_take'), { t: 'name_take', spoken: 'Nome un', clip: take(NAMED.mayor('Nome un')) });
      }
      const { game, players } = app.rooms.all()[0]!;
      const heard = async () => (await tablet.ok({ t: 'narrate', turn: game.state.turn }, 'narration')).clips.map(said) as string[];
      const ids = players.all().map(({ id }) => id);

      game.state.mayor = ids[1]!;
      game.debate({ text: '', line: 'mayor' });
      const [mayor, debate] = await heard();
      if (works) assert.equal(mayor, NAMED.mayor('Nome un'));
      assert.ok(debate!.length > 1000 && (works || mayor!.length > 1000));

      game.casualties([ids[1]!, ids[2]!], 'Verdict');
      const dead = await heard();
      if (works) assert.deepEqual(dead, [NAMED.outOne('Nome un'), NAMED.outOne('Nom2')]);
      else assert.ok(dead.length === 1 && dead[0]!.length > 1000);
      game.casualties([], 'Verdict');
      assert.ok((await heard())[0]!.length > 1000, 'personne à nommer');
    }
  });

  it('corriger son prénom : son téléphone seulement, jamais la nuit, et un échec garde l’ancienne écriture', async (t) => {
    let works = true;
    const { app, port } = await serve(t, { pace: 1, speak: async (text) => (works ? take(text) : null) });
    const { tablet, phones } = await seat(port);
    const [phone] = phones;
    await phone!.wait((m) => m.t === 'name_take');
    await tablet.refused({ t: 'say', spoken: 'x' }, 'NOT_PLAYER');
    await phone!.refused({ t: 'say', spoken: ' < ' }, 'BAD_NAME');
    works = false;
    assert.equal((await phone!.ok({ t: 'say', spoken: 'Autre' }, 'name_take')).clip, null);
    assert.equal(app.rooms.all()[0]!.players.all()[0]!.spoken, 'Nom0');
    await readyAll(phones);
    await tablet.table('NIGHT');
    const from = phone!.messages.length;
    await phone!.refused({ t: 'say', spoken: 'Nuit' }, 'FORBIDDEN');
    const back = await Client.open(port, 'player');
    await back.ok({ t: 'join', ...V, code: app.rooms.all()[0]!.code, token: phone!.seat.token }, 'joined');
    await back.ok({ t: 'ping' }, 'pong');
    assert.ok(![...back.messages, ...phone!.messages.slice(from)].some((m) => m.t === 'name_take'));

    const { port: silent } = await serve(t);
    const { phones: [mute] } = await seat(silent);
    await mute!.refused({ t: 'say', spoken: 'x' }, 'FORBIDDEN');
  });

  it('la voix distante : une panne, une réponse vide ou énorme rend null, et le journal ne cite aucun prénom', async (t) => {
    const answers: [number, Buffer][] = [[200, Buffer.from('son')], [500, Buffer.from('x')], [200, Buffer.alloc(0)], [200, Buffer.alloc(400_000)]];
    const received: string[] = [];
    const server = createServer(async (request, response) => {
      let body = '';
      for await (const part of request) body += part;
      received.push(`${request.method} ${request.url} ${body}`);
      const [status, sound] = answers.shift()!;
      response.writeHead(status).end(sound);
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    t.after(() => server.close());
    const logs: string[] = [];
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const speak = voiceClient(url, (...details) => logs.push(details.join(' ')));
    assert.deepEqual([await speak('Zoé.'), await speak('Zoé.'), await speak('Zoé.'), await speak('Zoé.')], [take('son'), null, null, null]);
    assert.deepEqual(received[0], 'POST /estelle Zoé.');
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    assert.equal(await speak('Zoé.'), null);
    assert.equal(logs.length, 4);
    assert.ok(!logs.join().includes('Zoé'));
  });
});
