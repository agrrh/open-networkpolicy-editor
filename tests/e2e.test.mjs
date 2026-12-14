import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from './harness.mjs';
import { plain } from './helpers.mjs';

// Handmade-политика: egress в outside (ipBlock) + egress в cluster (ns+pod).
function smokePolicyObj() {
  return {
    metadata: { name: 'smoke-test', namespace: 'default' },
    spec: {
      podSelector: { matchLabels: { app: 'smoke' } },
      policyTypes: ['Egress'],
      egress: [
        { to: [{ ipBlock: { cidr: '198.51.100.0/24' } }], ports: [{ protocol: 'TCP', port: 443 }] },
        {
          to: [{
            namespaceSelector: { matchLabels: { 'kubernetes.io/metadata.name': 'kube-system' } },
            podSelector: { matchLabels: { 'k8s-app': 'kube-dns' } },
          }],
          ports: [{ protocol: 'UDP', port: 53 }],
        },
      ],
    },
  };
}

function loadSmoke() {
  const helper = loadApp();
  const H = helper.window.NPE;
  const normalized = H.normalizePolicy(smokePolicyObj());
  const np = encodeURIComponent(H.toBase64Url(H.policyToYaml(normalized.policy)));
  const expected = plain(normalized.policy);
  helper.window.close();
  const dom = loadApp({ query: '?np=' + np });
  return { dom, d: dom.window.document, NPE: dom.window.NPE, expected };
}

test('e2e: загрузка handmade политики — чипы и стрелки', () => {
  const { dom, d } = loadSmoke();
  assert.equal(d.querySelectorAll('.slice-card[data-dir="egress"][data-zone="outside"] .chip').length, 1);
  assert.equal(d.querySelector('.slice-card[data-dir="egress"][data-zone="outside"] .chip-sign').textContent, 'cidr:198.51.100.0/24');
  assert.equal(d.querySelectorAll('.slice-card[data-dir="egress"][data-zone="cluster"] .chip').length, 1);
  assert.equal(d.querySelectorAll('.slice-card[data-dir="ingress"] .chip').length, 0);
  const paths = d.querySelectorAll('#arrows > path');
  assert.ok(paths.length >= 6, `ожидалось >= 6 стрелок, найдено ${paths.length}`);
  for (const p of paths) {
    assert.ok(!/NaN/.test(p.getAttribute('d') || ''), 'NaN в атрибуте d стрелки');
    assert.match(p.getAttribute('class') || '', /arrow-(ok|deny)/, 'класс стрелки arrow-ok/arrow-deny');
  }
  dom.window.close();
});

test('e2e: round-trip политики через URL (syncUrlNow)', () => {
  const { dom, NPE, expected } = loadSmoke();
  NPE.syncUrlNow();
  const np = new URL(dom.window.location.href).searchParams.get('np');
  const decoded = NPE.yamlToPolicy(NPE.fromBase64Url(np));
  assert.equal(decoded.ok, true);
  assert.deepEqual(plain(decoded.policy), expected);
  dom.window.close();
});

test('e2e: снятие policyTypes замком сохраняет правила в state', () => {
  const { dom, d, NPE } = loadSmoke();
  assert.ok(d.querySelector('.lock-btn[data-dir="egress"]').classList.contains('lock-closed'), 'Egress в policyTypes — замок закрыт');
  d.querySelector('.lock-btn[data-dir="egress"]').dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
  assert.ok(d.querySelector('.lock-btn[data-dir="egress"]').classList.contains('lock-open'), 'замок egress открыт');
  assert.equal(NPE.getState().spec.egress.length, 2);
  dom.window.close();
});

test('e2e: удаление чипа → пересчёт URL → новый DOM совпадает', () => {
  const { dom, d, NPE } = loadSmoke();
  const chipRemove = d.querySelector('.slice-card[data-dir="egress"][data-zone="outside"] .chip-remove');
  chipRemove.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
  NPE.syncUrlNow();
  const np2 = new URL(dom.window.location.href).searchParams.get('np');
  const dom2 = loadApp({ query: '?np=' + encodeURIComponent(np2) });
  assert.deepEqual(plain(dom2.window.NPE.getState()), plain(NPE.getState()));
  dom2.window.close();
  dom.window.close();
});