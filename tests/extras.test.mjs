import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from './harness.mjs';

function setup() {
  const dom = loadApp();
  return { dom, window: dom.window, d: dom.window.document, NPE: dom.window.NPE };
}

function click(dom, el) {
  el.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
}

function setVal(dom, el, v) {
  el.value = v;
  el.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  el.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
}

test('yaml-модалка: отражает state и применяет правки', () => {
  const { dom, d, NPE } = setup();
  click(dom, d.querySelector('#btn-yaml'));
  assert.ok(d.querySelector('#modal-yaml').classList.contains('open'));
  assert.match(d.querySelector('#yaml-text').value, /name: allow-web-and-dns/);
  // внешнее изменение не перезаписывает textarea
  NPE.setState(NPE.normalizePolicy({ metadata: { name: 'другая' }, spec: {} }).policy);
  assert.match(d.querySelector('#yaml-text').value, /name: allow-web-and-dns/);
  setVal(dom, d.querySelector('#yaml-text'), d.querySelector('#yaml-text').value.replace('name: allow-web-and-dns', 'name: из-yaml'));
  click(dom, d.querySelector('#modal-yaml .btn-apply'));
  assert.equal(NPE.getState().metadata.name, 'из-yaml');
  assert.ok(!d.querySelector('#modal-yaml').classList.contains('open'));
  dom.window.close();
});

test('yaml-модалка: ошибка парсинга не ломает state', () => {
  const { dom, d, NPE } = setup();
  const before = JSON.stringify(NPE.getState());
  click(dom, d.querySelector('#btn-yaml'));
  setVal(dom, d.querySelector('#yaml-text'), '{{[[');
  click(dom, d.querySelector('#modal-yaml .btn-apply'));
  assert.ok(d.querySelector('#modal-yaml').classList.contains('open'));
  assert.ok(d.querySelector('#yaml-error').textContent.length > 0);
  assert.equal(JSON.stringify(NPE.getState()), before);
  d.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  dom.window.close();
});

test('копирование ссылки: fallback prompt содержит np', () => {
  const { dom, d, NPE } = setup();
  let prompted = null;
  dom.window.prompt = (msg, def) => { prompted = def; return null; };
  Object.defineProperty(dom.window.navigator, 'clipboard', { value: undefined, configurable: true });
  click(dom, d.querySelector('#btn-copy'));
  assert.ok(prompted && prompted.includes('np='));
  const np = new URL(prompted).searchParams.get('np');
  assert.equal(NPE.yamlToPolicy(NPE.fromBase64Url(np)).policy.metadata.name, 'allow-web-and-dns');
  dom.window.close();
});

test('тост показывается при копировании', () => {
  const { dom, d } = setup();
  click(dom, d.querySelector('#btn-copy'));
  const toast = d.querySelector('#toast');
  assert.match(toast.textContent, /Ссылка скопирована/);
  assert.ok(toast.classList.contains('show'));
  dom.window.close();
});

test('Пример обновляет state и шапку', () => {
  const { dom, d, NPE } = setup();
  setVal(dom, d.querySelector('#policy-name'), 'ла-ла');
  click(dom, d.querySelector('#btn-sample'));
  assert.equal(NPE.getState().metadata.name, 'allow-web-and-dns');
  assert.equal(d.querySelector('#policy-name').value, 'allow-web-and-dns');
  dom.window.close();
});

test('сброс с подтверждением и без', () => {
  const { dom, d, NPE } = setup();
  NPE.setState(NPE.normalizePolicy({ metadata: { name: 'временная' }, spec: {} }).policy);
  dom.window.confirm = () => false;
  click(dom, d.querySelector('#btn-reset'));
  assert.equal(NPE.getState().metadata.name, 'временная');
  dom.window.confirm = () => true;
  click(dom, d.querySelector('#btn-reset'));
  assert.equal(NPE.getState().metadata.name, 'allow-web-and-dns');
  dom.window.close();
});