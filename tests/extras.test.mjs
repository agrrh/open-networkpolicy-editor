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

test('копирование ссылки: fallback prompt содержит np', () => {
  const { dom, d, NPE } = setup();
  let prompted = null;
  dom.window.prompt = (msg, def) => { prompted = def; return null; };
  Object.defineProperty(dom.window.navigator, 'clipboard', { value: undefined, configurable: true });
  click(dom, d.querySelector('#btn-copy'));
  assert.ok(prompted && prompted.includes('np='));
  const np = new URL(prompted).searchParams.get('np');
  assert.equal(NPE.yamlToPolicy(NPE.fromBase64Url(np)).policy.metadata.name, 'untitled-policy');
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

test('Пример обновляет state', () => {
  const { dom, d, NPE } = setup();
  NPE.setState(NPE.normalizePolicy({ metadata: { name: 'ла-ла' }, spec: {} }).policy);
  click(dom, d.querySelector('#btn-sample'));
  assert.equal(NPE.getState().metadata.name, 'untitled-policy');
  assert.match(d.querySelector('#yaml-text').value, /name: untitled-policy/);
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
  assert.equal(NPE.getState().metadata.name, 'untitled-policy');
  dom.window.close();
});