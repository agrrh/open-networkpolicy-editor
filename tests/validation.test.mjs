import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from './harness.mjs';

function setup() {
  const dom = loadApp();
  return { dom, window: dom.window, d: dom.window.document, NPE: dom.window.NPE };
}

function setVal(el, v) {
  el.value = v;
  el.dispatchEvent(new el.ownerDocument.defaultView.Event('input', { bubbles: true }));
}

const BAD_YAML = [
  'apiVersion: networking.k8s.io/v1',
  'kind: NetworkPolicy',
  'metadata:',
  '  name: bad',
  'spec:',
  '  podSelector: {}',
  '  policyTypes:',
  '    - Ingress',
  '  ingress:',
  '    - from:',
  '        - ipBlock:',
  '            cidr: 10.0.0.0/8',
  '      ports:',
  '        - port: 0',
  '',
].join('\n');

test('дефолтная политика: ошибок схемы нет, блок скрыт', () => {
  const { dom, d } = setup();
  const box = d.querySelector('#yaml-errors');
  assert.ok(box, '#yaml-errors существует');
  assert.ok(box.hidden);
  assert.equal(box.textContent, '');
  dom.window.close();
});

test('невалидный state через setState → ошибки схемы видны сразу', () => {
  const { dom, d, NPE } = setup();
  const bad = NPE.normalizePolicy({
    metadata: { name: 'bad' },
    spec: { policyTypes: ['Ingress'], ingress: [{ from: [{ ipBlock: { cidr: '10.0.0.0/8' } }], ports: [{ port: 0 }] }] },
  }).policy;
  NPE.setState(bad);
  const box = d.querySelector('#yaml-errors');
  assert.ok(!box.hidden, 'блок ошибок виден');
  assert.match(box.textContent, /ports\[0\]\.port/);
  dom.window.close();
});

test('живой YAML: невалидная схема отображается при вводе, чинится сразу', () => {
  const { dom, d, NPE } = setup();
  const ta = d.querySelector('#yaml-text');
  setVal(ta, BAD_YAML);
  const box = d.querySelector('#yaml-errors');
  assert.ok(!box.hidden, 'ошибки схемы видны сразу после ввода');
  assert.match(box.textContent, /ingress\[0\]\.ports\[0\]\.port/);
  assert.equal(d.querySelector('#yaml-error').hidden, true, 'синтаксических ошибок нет — блок парсинга скрыт');
  assert.equal(NPE.getState().metadata.name, 'bad', 'state применён (YAML валиден синтаксически)');
  // чиним порт
  setVal(ta, BAD_YAML.replace('port: 0', 'port: 8080'));
  assert.ok(box.hidden, 'после исправления блок скрыт');
  assert.equal(d.querySelector('#yaml-errors').textContent, '');
  dom.window.close();
});

test('битый синтаксис YAML: показывается ошибка парсинга, не схема', () => {
  const { dom, d } = setup();
  setVal(d.querySelector('#yaml-text'), '{{[[');
  assert.ok(!d.querySelector('#yaml-error').hidden);
  assert.match(d.querySelector('#yaml-error').textContent, /.+/);
  dom.window.close();
});
