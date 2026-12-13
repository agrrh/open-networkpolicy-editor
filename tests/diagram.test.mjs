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

test('дефолтная политика: 6 зон, замки открыты (разрешает), без чипов', () => {
  const { dom, d } = setup();
  const cards = d.querySelectorAll('.slice-card');
  assert.equal(cards.length, 6);
  assert.equal(d.querySelector('.slice-card[data-dir="ingress"][data-zone="outside"] h3').textContent, 'Outside the cluster');
  assert.equal(d.querySelector('.slice-card[data-dir="ingress"][data-zone="sameNs"] h3').textContent, 'In the same Namespace');
  assert.equal(d.querySelector('.slice-card[data-dir="egress"][data-zone="cluster"] h3').textContent, 'Inside the cluster');
  assert.equal(d.querySelectorAll('.chip').length, 0);
  assert.ok(d.querySelector('.lock-btn[data-dir="ingress"]').classList.contains('lock-open'), 'замок ingress открыт');
  assert.ok(d.querySelector('.lock-btn[data-dir="egress"]').classList.contains('lock-open'), 'замок egress открыт');
  assert.equal(d.querySelector('#pod-name').textContent, 'untitled-policy');
  assert.equal(d.querySelector('#ptype-ingress'), null, 'чекбоксов больше нет');
  assert.equal(d.querySelector('#ptype-egress'), null, 'чекбоксов больше нет');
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
  assert.ok(d.querySelector('.lock-btn[data-dir="ingress"]').classList.contains('lock-closed'), 'policyTypes содержит Ingress — замок закрыт');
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

test('снятие policyTypes через замок: замок открывается, пометка, правила остаются', () => {
  const { dom, window, d, NPE } = setup();
  seedRich({ d, NPE });
  assert.ok(d.querySelector('.lock-btn[data-dir="ingress"]').classList.contains('lock-closed'), 'policyTypes содержит Ingress — замок закрыт');
  d.querySelector('.lock-btn[data-dir="ingress"]').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  assert.equal(NPE.getState().spec.ingress.length, 2);
  assert.ok(!NPE.getState().spec.policyTypes.includes('Ingress'));
  assert.ok(d.querySelector('.lock-btn[data-dir="ingress"]').classList.contains('lock-open'), 'замок ingress открыт');
  assert.match(d.querySelector('.hidden-rules-note[data-dir="ingress"]').textContent, /\(2\)/);
  d.querySelector('.lock-btn[data-dir="ingress"]').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  assert.equal(d.querySelectorAll('.slice-card[data-dir="ingress"] .chip').length, 2);
  dom.window.close();
});

test('deny-all: замок ingress закрыт (красный), egress открыт', () => {
  const { dom, d, NPE } = setup();
  NPE.setState(NPE.normalizePolicy({ metadata: { name: 't' }, spec: { policyTypes: ['Ingress'], ingress: [] } }).policy);
  assert.ok(d.querySelector('.lock-btn[data-dir="ingress"]').classList.contains('lock-closed'), 'ingress запрещён по умолчанию');
  assert.ok(d.querySelector('.lock-btn[data-dir="egress"]').classList.contains('lock-open'), 'egress разрешён по умолчанию');
  assert.ok(d.querySelector('.hidden-rules-note[data-dir="ingress"]').hidden);
  dom.window.close();
});

test('клик по замку тогглает policyType: визуализация + YAML', () => {
  const { dom, window, d, NPE } = setup();
  const lock = d.querySelector('.lock-btn[data-dir="ingress"]');
  assert.ok(lock.classList.contains('lock-open'), 'по умолчанию разрешает — замок открыт');
  lock.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  assert.ok(NPE.getState().spec.policyTypes.includes('Ingress'), 'Ingress добавлен в policyTypes');
  assert.ok(d.querySelector('.lock-btn[data-dir="ingress"]').classList.contains('lock-closed'), 'замок закрыт');
  assert.match(d.querySelector('#yaml-text').value, /- Ingress/, 'YAML обновлён');
  assert.equal(d.querySelector('#ptype-ingress'), null, 'чекбоксов больше нет — тоггл только замками');
  d.querySelector('.lock-btn[data-dir="ingress"]').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  assert.ok(!NPE.getState().spec.policyTypes.includes('Ingress'), 'Ingress убран из policyTypes');
  assert.ok(d.querySelector('.lock-btn[data-dir="ingress"]').classList.contains('lock-open'), 'замок снова открыт');
  assert.ok(!/- Ingress/.test(d.querySelector('#yaml-text').value), 'YAML снова без Ingress');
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