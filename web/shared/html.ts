/** Fragment HTML sûr : toute valeur insérée est échappée, sauf un autre fragment. */
export class Html {
  readonly text: string;
  constructor(text: string) { this.text = text; }
}

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

type Part = Html | string | number | boolean | null | undefined | readonly Part[];
function render(part: Part): string {
  if (part instanceof Html) return part.text;
  if (Array.isArray(part)) return part.map(render).join('');
  if (part === false || part === null || part === undefined) return '';
  return String(part).replace(/[&<>"']/g, (c) => ESCAPES[c]!);
}

export const html = (strings: TemplateStringsArray, ...parts: Part[]): Html =>
  new Html(strings.map((text, i) => text + render(parts[i])).join(''));

export const draw = (root: Element, content: Html): void => { root.innerHTML = content.text; };

const drawn = new WeakMap<Element, string>();
/** Comme `draw`, mais un contenu identique reste en place : un bouton ne disparaît pas sous le doigt. Seul à écrire dans `root`. */
export function refresh(root: Element, content: Html): void {
  if (drawn.get(root) === content.text) return;
  drawn.set(root, content.text);
  draw(root, content);
}
