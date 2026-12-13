import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from './harness.mjs';

function setup() {
  const dom = loadApp();
  return { dom, window: dom.window, d: dom.window.document };
}

function drag(dom, fromClientY, toClientY) {
  const rz = dom.window.document.getElementById('panel-resizer');
  rz.dispatchEvent(new dom.window.MouseEvent('mousedown', { bubbles: true, clientY: fromClientY }));
  dom.window.dispatchEvent(new dom.window.MouseEvent('mousemove', { bubbles: true, clientY: toClientY }));
  dom.window.dispatchEvent(new dom.window.MouseEvent('mouseup', { bubbles: true }));
}

test('ресайзер находится между визуализацией и YAML-панелью', () => {
  const { dom, d } = setup();
  const rz = d.querySelector('#panel-resizer');
  assert.ok(rz, 'ресайзер существует');
  assert.equal(rz.previousElementSibling.id, 'viz');
  assert.equal(rz.nextElementSibling.id, 'yaml-panel');
  dom.window.close();
});

test('перетаскивание ресайзера меняет высоту панели и сохраняется в localStorage', () => {
  const { dom, window, d } = setup();
  const panel = d.querySelector('#yaml-panel');
  drag(dom, window.innerHeight - 300, window.innerHeight - 300);
  assert.equal(panel.style.flex, '0 0 300px');
  assert.equal(window.localStorage.getItem('npe-yaml-panel-px'), '300');
  dom.window.close();
});

test(' ресайзер ограничивает высоту панели снизу и сверху', () => {
  const { dom, window } = setup();
  const panel = dom.window.document.querySelector('#yaml-panel');
  // тянем вверх: панель не может занять больше, чем innerHeight - 160
  drag(dom, 5, 5);
  assert.equal(panel.style.flex, `0 0 ${window.innerHeight - 160}px`);
  // тянем вниз: минимум 100px
  drag(dom, window.innerHeight - 5, window.innerHeight - 5);
  assert.equal(panel.style.flex, '0 0 100px');
  dom.window.close();
});

test('mousemove без mousedown игнорируется', () => {
  const { dom, window, d } = setup();
  const panel = d.querySelector('#yaml-panel');
  window.dispatchEvent(new window.MouseEvent('mousemove', { bubbles: true, clientY: window.innerHeight - 250 }));
  assert.equal(panel.style.flex, '');
  dom.window.close();
});
