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

test('ввод в шапке обновляет state и не теряет фокус', () => {
  const { dom, d, NPE } = setup();
  const input = d.querySelector('#policy-name');
  assert.ok(input, '#policy-name должен существовать');
  input.focus();
  setVal(dom, input, 'новый-имя');
  assert.equal(NPE.getState().metadata.name, 'новый-имя');
  assert.equal(d.querySelector('#pod-name').textContent, 'новый-имя');
  assert.equal(d.activeElement, input);
  dom.window.close();
});

test('ввод namespace обновляет state', () => {
  const { dom, d, NPE } = setup();
  const input = d.querySelector('#policy-namespace');
  assert.ok(input, '#policy-namespace должен существовать');
  setVal(dom, input, 'kube-test');
  assert.equal(NPE.getState().metadata.namespace, 'kube-test');
  dom.window.close();
});

test('модалка podSelector: правка меток', () => {
  const { dom, d, NPE } = setup();
  NPE.setState(NPE.normalizePolicy({ metadata: { name: 't' }, spec: { podSelector: { matchLabels: { app: 'web' } } } }).policy);
  click(dom, d.querySelector('#pod-selector-summary'));
  assert.ok(d.querySelector('#modal-selector').classList.contains('open'));
  assert.equal(d.querySelector('#modal-selector .modal-title').textContent, 'Селектор пода (podSelector)');
  const val = d.querySelector('#modal-selector .label-row .label-val');
  setVal(dom, val, 'api');
  click(dom, d.querySelector('#modal-selector .btn-apply'));
  assert.equal(NPE.getState().spec.podSelector.matchLabels.app, 'api');
  assert.match(d.querySelector('#pod-selector-summary').textContent, /app=api/);
  dom.window.close();
});

test('модалка podSelector: битое выражение блокирует apply', () => {
  const { dom, d } = setup();
  click(dom, d.querySelector('#pod-selector-summary'));
  click(dom, d.querySelector('#modal-selector .btn-add-expr'));
  setVal(dom, d.querySelector('#modal-selector .expr-row .expr-key'), 'tier');
  setVal(dom, d.querySelector('#modal-selector .expr-row .expr-op'), 'In');
  click(dom, d.querySelector('#modal-selector .btn-apply'));
  assert.ok(d.querySelector('#modal-selector').classList.contains('open'));
  assert.ok(d.querySelector('#modal-selector .modal-errors').textContent.length > 0);
  d.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.ok(!d.querySelector('#modal-selector').classList.contains('open'));
  dom.window.close();
});

test('шапка инициализируется из примера при bootstrap', () => {
  const { dom, d } = setup();
  assert.equal(d.querySelector('#policy-name').value, 'untitled-policy');
  assert.equal(d.querySelector('#policy-namespace').value, '');
  dom.window.close();
});