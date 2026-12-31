/** Élément que la page contient toujours. */
export function $<T extends Element = HTMLElement>(selector: string, root: ParentNode = document): T {
  const element = root.querySelector<T>(selector);
  if (!element) throw new Error(`Élément absent : ${selector}`);
  return element;
}

export const $$ = <T extends HTMLElement = HTMLElement>(selector: string, root: ParentNode = document): T[] =>
  [...root.querySelectorAll<T>(selector)];

let hiding: ReturnType<typeof setTimeout> | undefined;
/** Message bref, ou permanent si `ms` vaut 0. */
export function toast(text: string, ms = 4500): void {
  const box = $('#toast');
  box.textContent = text;
  box.hidden = false;
  clearTimeout(hiding);
  if (ms) hiding = setTimeout(() => { box.hidden = true; }, ms);
}
