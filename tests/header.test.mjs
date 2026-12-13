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

test('в шапке только заголовок; кнопки действий — в YAML-секции', () => {
  const { dom, d } = setup();
  assert.equal(d.querySelector('#policy-name'), null, 'поля metadata.name нет');
  assert.equal(d.querySelector('#policy-namespace'), null, 'поля metadata.namespace нет');
  const title = d.querySelector('.app-title');
  assert.ok(title, 'заголовок на месте');
  assert.equal(title.textContent, 'Open NetworkPolicy Editor');
  assert.equal(d.querySelector('#app-header .header-actions'), null, 'в шапке нет контейнера с кнопками');
  assert.equal(d.querySelector('#btn-sample'), null, 'кнопка Example убрана');
  for (const id of ['btn-reset', 'btn-copy', 'btn-download']) {
    const el = d.querySelector('#' + id);
    assert.ok(el, id + ' существует');
    assert.ok(el.closest('#yaml-panel'), id + ' внутри YAML-секции');
  }
  dom.window.close();
});

test('модалка podSelector: правка меток', () => {
  const { dom, d, NPE } = setup();
  NPE.setState(NPE.normalizePolicy({ metadata: { name: 't' }, spec: { podSelector: { matchLabels: { app: 'web' } } } }).policy);
  click(dom, d.querySelector('#pod-selector-summary'));
  assert.ok(d.querySelector('#modal-selector').classList.contains('open'));
  assert.equal(d.querySelector('#modal-selector .modal-title').textContent, 'Pod selector (podSelector)');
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

test('шапка строится один раз при bootstrap', () => {
  const { dom, d } = setup();
  assert.equal(d.querySelectorAll('.app-title').length, 1, 'ровно один заголовок');
  assert.equal(d.querySelectorAll('#app-header').length, 1, 'ровно одна шапка');
  assert.equal(d.querySelectorAll('#yaml-actions button').length, 3, 'ровно три кнопки в YAML-секции');
  dom.window.close();
});