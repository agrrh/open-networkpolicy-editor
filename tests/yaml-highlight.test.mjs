import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from './harness.mjs';

function setup() {
  const dom = loadApp();
  return { dom, window: dom.window, d: dom.window.document };
}

function setVal(el, v) {
  el.value = v;
  el.dispatchEvent(new el.ownerDocument.defaultView.Event('input', { bubbles: true }));
}

function gutterLines(gutter) {
  return gutter.textContent.split('\n').filter(s => s !== '');
}

test('Prism загружен: manual-режим и yaml-грамматика на месте', () => {
  const { dom } = setup();
  const P = dom.window.Prism;
  assert.ok(P, 'window.Prism существует');
  assert.equal(P.manual, true, 'авто-подсветка отключена');
  assert.ok(P.languages && P.languages.yaml, 'yaml-грамматика загружена');
  dom.window.close();
});

test('структура редактора: gutter, подсветка, textarea-оверлей', () => {
  const { dom, d } = setup();
  const ed = d.querySelector('#yaml-editor');
  assert.ok(ed, '#yaml-editor существует');
  assert.ok(ed.querySelector('#yaml-gutter-inner'), 'gutter есть');
  const codeWrap = ed.querySelector('#yaml-code');
  assert.ok(codeWrap, '#yaml-code есть');
  assert.ok(codeWrap.querySelector('#yaml-highlight'), 'pre-подсветка внутри #yaml-code');
  assert.equal(codeWrap.querySelector('textarea'), d.querySelector('#yaml-text'), 'textarea #yaml-text внутри #yaml-code');
  dom.window.close();
});

test('первичная отрисовка: ключи подсвечены, номера строк соответствуют', () => {
  const { dom, d } = setup();
  const code = d.querySelector('#yaml-code-inner');
  assert.match(code.innerHTML, /class="token key atrule">apiVersion</, 'ключ apiVersion подсвечен');
  const ta = d.querySelector('#yaml-text');
  const gutter = d.querySelector('#yaml-gutter-inner');
  const expected = ta.value.split('\n').map((_, i) => String(i + 1)).join('\n') + '\n';
  assert.equal(gutter.textContent, expected, 'номера строк = числу строк textarea');
  dom.window.close();
});

test('правка в фокусе: подсветка и номера обновляются, state применяется', () => {
  const { dom, d } = setup();
  const ta = d.querySelector('#yaml-text');
  const canonical = dom.window.NPE.policyToYaml(dom.window.NPE.getState());
  ta.focus();
  setVal(ta, canonical.replace('name: untitled-policy', 'name: под-светкой'));
  assert.equal(dom.window.NPE.getState().metadata.name, 'под-светкой');
  assert.match(ta.value, /под-светкой/, 'фокус сохранён, текст не перезаписан');
  const code = d.querySelector('#yaml-code-inner');
  assert.match(code.textContent, /под-светкой/, 'подсветка отражает правку');
  const gutter = d.querySelector('#yaml-gutter-inner');
  assert.deepEqual(gutterLines(gutter), ta.value.split('\n').map((_, i) => String(i + 1)));
  ta.blur();
  dom.window.close();
});

test('битый YAML: ошибка парсинга видна, подсветка деградирует gracefully', () => {
  const { dom, d } = setup();
  const ta = d.querySelector('#yaml-text');
  setVal(ta, 'a: 1\nb: [\n');
  assert.ok(!d.querySelector('#yaml-error').hidden, 'ошибка парсинга показана');
  const gutter = d.querySelector('#yaml-gutter-inner');
  assert.deepEqual(gutterLines(gutter), ['1', '2', '3'], '3 строки (последняя пустая)');
  const code = d.querySelector('#yaml-code-inner');
  assert.match(code.textContent, /a: 1/);
  dom.window.close();
});

test('изменение state → подсветка обновляется', () => {
  const { dom, d } = setup();
  const NPE = dom.window.NPE;
  NPE.setState(NPE.normalizePolicy({ metadata: { name: 'имя-из-state' }, spec: {} }).policy);
  const code = d.querySelector('#yaml-code-inner');
  assert.match(code.textContent, /имя-из-state/);
  dom.window.close();
});

test('scroll синхронизируется без исключений', () => {
  const { dom, d } = setup();
  const ta = d.querySelector('#yaml-text');
  ta.dispatchEvent(new dom.window.Event('scroll'));
  const gutter = d.querySelector('#yaml-gutter-inner');
  assert.match(gutter.style.transform, /translateY\(-?\d+px\)/);
  dom.window.close();
});

test('XSS: пользовательский текст экранируется в подсветке', () => {
  const { dom, d } = setup();
  const ta = d.querySelector('#yaml-text');
  ta.focus();
  setVal(ta, 'x: "<img src=x onerror=alert(1)>"\n');
  const code = d.querySelector('#yaml-code-inner');
  assert.equal(code.querySelector('img'), null, 'img не создан');
  assert.match(code.innerHTML, /&lt;img|onerror/, 'текст экранирован');
  dom.window.close();
});
