import { $ } from '../shared/dom.ts';

export const cleanCode = (value: string | null): string =>
  (value ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);

export interface JoinState { code: string; askCode: boolean; joining: boolean; error: string }

/** Formulaire d'arrivée : le code vient du QR, ou se tape quand il manque. */
export class JoinView {
  readonly #code = $<HTMLInputElement>('#i-code');
  readonly #name = $<HTMLInputElement>('#i-name');

  constructor(join: (name: string, code: string) => void) {
    $('#f-join').addEventListener('submit', (event) => {
      event.preventDefault();
      join(this.#name.value.trim(), cleanCode(this.#code.value));
    });
  }

  draw({ code, askCode, joining, error }: JoinState): void {
    $('#j-code-row').hidden = !askCode;
    if (askCode && !this.#code.value) this.#code.value = code;
    $('#j-lead').textContent = askCode ? 'Entre le code affiché sur la tablette.'
      : `Partie ${code}. Choisis le nom que le village connaîtra.`;
    $('#e-join').textContent = error;
    const button = $<HTMLButtonElement>('#b-join');
    button.disabled = joining;
    button.textContent = joining ? 'Connexion…' : 'Rejoindre la partie';
  }

  focus(field: 'code' | 'name'): void { (field === 'code' ? this.#code : this.#name).focus(); }
}
