import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from './harness.mjs';
import { plain } from './helpers.mjs';
import { RICH_RAW } from './fixtures.mjs';

function setup() {
  const dom = loadApp();
  return { dom, window: dom.window, d: dom.window.document, NPE: dom.window.NPE };
}

function seedRich(ctx) {
  ctx.NPE.setState(ctx.NPE.normalizePolicy(RICH_RAW).policy);
}

function click(dom, el) {
  el.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
}

function setVal(dom, el, v) {
  el.value = v;
  el.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  el.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
}

test('+ Правило в ipBlock-зоне: пресет типа и создание правила', () => {
  const { dom, d, NPE } = setup();
  click(dom, d.querySelector('.add-rule-btn[data-dir="egress"][data-zone="outside"]'));
  assert.ok(d.querySelector('#modal-rule').classList.contains('open'));
  assert.equal(d.querySelector('#modal-rule .modal-title').textContent, 'Правило: Egress');
  assert.equal(d.querySelector('#modal-rule .peer-type').value, 'ipBlock');
  setVal(dom, d.querySelector('#modal-rule .peer-ipblock-cidr'), '192.0.2.0/24');
  const portsAll = d.querySelector('#modal-rule .ports-all');
  portsAll.checked = false;
  portsAll.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
  click(dom, d.querySelector('#modal-rule .btn-add-port'));
  setVal(dom, d.querySelector('#modal-rule .port-row .port-num'), '443');
  setVal(dom, d.querySelector('#modal-rule .port-row .port-proto'), 'TCP');
  click(dom, d.querySelector('#modal-rule .btn-apply'));
  const egr = NPE.getState().spec.egress;
  assert.equal(egr.length, 1);
  assert.deepEqual(plain(egr[0].to[0]), { ipBlock: { cidr: '192.0.2.0/24' } });
  assert.deepEqual(plain(egr[0].ports), [{ port: 443, protocol: 'TCP' }]);
  assert.equal(d.querySelector('.slice-card[data-dir="egress"][data-zone="outside"] .chip-label').textContent, '192.0.2.0/24');
  dom.window.close();
});

test('валидация блокирует apply', () => {
  const { dom, d, NPE } = setup();
  const before = JSON.stringify(NPE.getState());
  click(dom, d.querySelector('.add-rule-btn[data-dir="ingress"][data-zone="outside"]'));
  setVal(dom, d.querySelector('#modal-rule .peer-ipblock-cidr'), 'garbage');
  click(dom, d.querySelector('#modal-rule .btn-apply'));
  assert.ok(d.querySelector('#modal-rule').classList.contains('open'));
  assert.ok(d.querySelector('#modal-rule .modal-errors').textContent.length > 0);
  assert.equal(JSON.stringify(NPE.getState()), before, 'state не изменился после заблокированного apply');
  click(dom, d.querySelector('#modal-rule .btn-cancel'));
  assert.ok(!d.querySelector('#modal-rule').classList.contains('open'));
  dom.window.close();
});

test('авто-включение policyTypes при добавлении правила', () => {
  const { dom, d, NPE } = setup();
  NPE.setState(NPE.normalizePolicy({ metadata: { name: 't' }, spec: { policyTypes: ['Egress'], egress: [] } }).policy);
  click(dom, d.querySelector('.add-rule-btn[data-dir="ingress"][data-zone="sameNs"]'));
  setVal(dom, d.querySelector('#modal-rule .peer-labels .label-key'), 'app');
  setVal(dom, d.querySelector('#modal-rule .peer-labels .label-val'), 'web');
  click(dom, d.querySelector('#modal-rule .btn-apply'));
  assert.ok(NPE.getState().spec.policyTypes.includes('Ingress'));
  assert.deepEqual(plain(NPE.getState().spec.ingress[0].from[0].podSelector), { matchLabels: { app: 'web' } });
  dom.window.close();
});

test('редактирование существующего правила через чип', () => {
  const { dom, d, NPE } = setup();
  seedRich({ d, NPE });
  click(dom, d.querySelector('.slice-card[data-dir="egress"][data-zone="cluster"] .chip-edit'));
  assert.equal(d.querySelector('#modal-rule .peer-type').value, 'cluster');
  const keyInput = [...d.querySelectorAll('#modal-rule .peer-labels .label-key')].find(i => i.value === 'kubernetes.io/metadata.name');
  assert.ok(keyInput);
  const podKey = [...d.querySelectorAll('#modal-rule .peer-labels .label-key')].find(i => i.value === 'k8s-app');
  assert.ok(podKey);
  setVal(dom, podKey.nextElementSibling, 'core-dns');
  click(dom, d.querySelector('#modal-rule .btn-apply'));
  assert.equal(NPE.getState().spec.egress[0].to[0].podSelector.matchLabels['k8s-app'], 'core-dns');
  assert.equal(d.querySelector('.slice-card[data-dir="egress"][data-zone="cluster"] .chip-label').textContent, 'в NS kube-system поды k8s-app=core-dns');
  dom.window.close();
});

test('удаление правила', () => {
  const { dom, d, NPE } = setup();
  seedRich({ d, NPE });
  click(dom, d.querySelector('.slice-card[data-dir="ingress"][data-zone="sameNs"] .chip-edit'));
  click(dom, d.querySelector('#modal-rule .btn-del-rule'));
  assert.equal(NPE.getState().spec.ingress.length, 1);
  assert.ok(!d.querySelector('#modal-rule').classList.contains('open'));
  dom.window.close();
});

test('esc закрывает без применения; add-peer добавляет sameNs', () => {
  const { dom, d, NPE } = setup();
  seedRich({ d, NPE });
  click(dom, d.querySelector('.add-rule-btn[data-dir="egress"][data-zone="sameNs"]'));
  click(dom, d.querySelector('#modal-rule .btn-add-peer'));
  assert.equal(d.querySelectorAll('#modal-rule .peer-item').length, 2);
  d.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.ok(!d.querySelector('#modal-rule').classList.contains('open'));
  assert.equal(NPE.getState().spec.egress.length, 1);
  dom.window.close();
});

test('удаление peer-item внутри модалки', () => {
  const { dom, d, NPE } = setup();
  NPE.setState(NPE.normalizePolicy({ metadata: { name: 't' }, spec: { policyTypes: ['Ingress'], ingress: [ { from: [ { podSelector: { matchLabels: { a: 'b' } } }, { ipBlock: { cidr: '10.0.0.0/8' } } ] } ] } }).policy);
  click(dom, d.querySelector('.slice-card[data-dir="ingress"][data-zone="sameNs"] .chip-edit'));
  assert.equal(d.querySelectorAll('#modal-rule .peer-item').length, 2);
  click(dom, d.querySelectorAll('#modal-rule .peer-del')[1]);
  click(dom, d.querySelector('#modal-rule .btn-apply'));
  assert.deepEqual(plain(NPE.getState().spec.ingress[0].from), [{ podSelector: { matchLabels: { a: 'b' } } }]);
  dom.window.close();
});