import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from './harness.mjs';

test('страница загружается, js-yaml и NPE на месте', () => {
  const dom = loadApp();
  const { window } = dom;
  assert.ok(window.jsyaml, 'js-yaml инлайн отсутствует');
  assert.equal(typeof window.NPE, 'object');
  assert.ok(window.document.querySelector('#app'));
  dom.window.close();
});