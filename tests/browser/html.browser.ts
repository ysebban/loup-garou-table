import assert from 'node:assert/strict';
import { it } from 'node:test';
import { html } from '../../web/shared/html.ts';

it('le gabarit échappe texte et attributs, garde les fragments, omet les valeurs vides', () => {
  const evil = `"><img onerror='x'>&`;
  const safe = '&quot;&gt;&lt;img onerror=&#39;x&#39;&gt;&amp;';
  assert.equal(html`<p title="${evil}">${evil}</p>`.text, `<p title="${safe}">${safe}</p>`);
  assert.equal(html`${[1, 2].map((n) => html`<b>${n}</b>`)}${false}${null}${undefined}${0}${''}`.text, '<b>1</b><b>2</b>0');
});
