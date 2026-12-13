import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from './harness.mjs';
import { plain } from './helpers.mjs';
import { RICH_RAW } from './fixtures.mjs';

function setup() {
  const dom = loadApp();
  return { dom, window: dom.window, d: dom.window.document, NPE: dom.window.NPE };
}

function seedRich({ d, NPE }) {
  NPE.setState(NPE.normalizePolicy(RICH_RAW).policy);
}

test('дефолтная политика: 6 зон, баннеры «All traffic allowed», без чипов', () => {
  const { dom, d } = setup();
  const cards = d.querySelectorAll('.slice-card');
  assert.equal(cards.length, 6);
  assert.equal(d.querySelector('.slice-card[data-dir="ingress"][data-zone="outside"] h3').textContent, 'Outside the cluster');
  assert.equal(d.querySelector('.slice-card[data-dir="ingress"][data-zone="sameNs"] h3').textContent, 'In the same Namespace');
  assert.equal(d.querySelector('.slice-card[data-dir="egress"][data-zone="cluster"] h3').textContent, 'Inside the cluster');
  assert.equal(d.querySelectorAll('.chip').length, 0);
  assert.equal(d.querySelector('.col-banner[data-dir="ingress"]').textContent, 'All traffic allowed');
  assert.equal(d.querySelector('.col-banner[data-dir="egress"]').textContent, 'All traffic allowed');
  assert.equal(d.querySelector('#pod-name').textContent, 'untitled-policy');
  assert.equal(d.querySelector('#ptype-ingress').checked, false);
  assert.equal(d.querySelector('#ptype-egress').checked, false);
  dom.window.close();
});

test('богатая политика: чипы по зонам', () => {
  const { dom, d, NPE } = setup();
  seedRich({ d, NPE });
  const ingChips = d.querySelectorAll('.slice-card[data-dir="ingress"] .chip');
  assert.equal(ingChips.length, 2);
  assert.equal(d.querySelector('.slice-card[data-dir="ingress"][data-zone="sameNs"] .chip-label').textContent, 'role=frontend');
  assert.equal(d.querySelector('.slice-card[data-dir="egress"][data-zone="cluster"] .chip-label').textContent, 'in NS kube-system pods k8s-app=kube-dns');
  assert.equal(d.querySelector('#pod-name').textContent, 'allow-web-and-dns');
  assert.equal(d.querySelector('#ptype-ingress').checked, true);
  dom.window.close();
});

test('стрелки есть и без NaN при нулевых rect', () => {
  const { dom, d } = setup();
  const paths = d.querySelectorAll('#arrows path');
  assert.ok(paths.length >= 6, `ожидалось >= 6 стрелок, найдено ${paths.length}`);
  for (const p of paths) assert.ok(!/NaN/.test(p.getAttribute('d') || ''), 'NaN в d атрибуте стрелки');
  dom.window.close();
});

test('маркеры стрелок: разрешение — зелёный, запрет — красный', () => {
  const { dom, d } = setup();
  const ok = d.querySelector('#arrows marker#arrow-head path');
  const deny = d.querySelector('#arrows marker#arrow-head-deny path');
  assert.ok(ok && deny, 'оба маркера существуют');
  assert.equal(ok.getAttribute('fill'), '#0f9960');
  assert.equal(deny.getAttribute('fill'), '#da1e28');
  dom.window.close();
});

test('снятие policyTypes: баннер + пометка, правила остаются', () => {
  const { dom, window, d, NPE } = setup();
  seedRich({ d, NPE });
  const cb = d.querySelector('#ptype-ingress');
  cb.checked = false;
  cb.dispatchEvent(new window.Event('change', { bubbles: true }));
  assert.equal(NPE.getState().spec.ingress.length, 2);
  assert.ok(!NPE.getState().spec.policyTypes.includes('Ingress'));
  assert.equal(d.querySelector('.col-banner[data-dir="ingress"]').textContent, 'All traffic allowed');
  assert.match(d.querySelector('.hidden-rules-note[data-dir="ingress"]').textContent, /\(2\)/);
  cb.checked = true;
  cb.dispatchEvent(new window.Event('change', { bubbles: true }));
  assert.equal(d.querySelectorAll('.slice-card[data-dir="ingress"] .chip').length, 2);
  dom.window.close();
});

test('deny-all и allow-all баннеры', () => {
  const { dom, d, NPE } = setup();
  NPE.setState(NPE.normalizePolicy({ metadata: { name: 't' }, spec: { policyTypes: ['Ingress'], ingress: [] } }).policy);
  assert.equal(d.querySelector('.col-banner[data-dir="ingress"]').textContent, 'All traffic denied');
  assert.ok(d.querySelector('.hidden-rules-note[data-dir="ingress"]').hidden);
  dom.window.close();
});

test('удаление последнего peer-item оставляет правило «любой источник»', () => {
  const { dom, window, d, NPE } = setup();
  seedRich({ d, NPE });
  const chip = d.querySelector('.slice-card[data-dir="ingress"][data-zone="sameNs"] .chip');
  chip.querySelector('.chip-remove').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  const rule = NPE.getState().spec.ingress[0];
  assert.ok(!('from' in rule));
  assert.ok(rule.ports);
  assert.equal(d.querySelector('.any-banner[data-dir="ingress"]').textContent, 'All traffic');
  dom.window.close();
});