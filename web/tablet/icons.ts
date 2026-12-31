import { html } from '../shared/html.ts';

const PATHS = {
  sound: 'M3 9h4l5-4v14l-5-4H3z M16 8q4 4 0 8 M19 5q7 7 0 14',
  muted: 'M3 9h4l5-4v14l-5-4H3z M16 9l6 6m0-6-6 6',
  arrow: 'M3 12h17m-7-7 7 7-7 7',
  people: 'M4 20v-1a6 6 0 0 1 12 0v1 M14 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M17 4q6 4 0 7m1 3q4 1 4 6',
  check: 'M5 12l5 5 9-10',
  plus: 'M4 12h16M12 4v16',
  minus: 'M4 12h16',
  book: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
};

export const icon = (name: keyof typeof PATHS) => html`<svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${PATHS[name]}"/></svg>`;
