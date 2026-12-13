import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from './harness.mjs';
import { plain } from './helpers.mjs';
import { RICH_RAW } from './fixtures.mjs';

function setup() {
  const dom = loadApp();
  return { dom, NPE: dom.window.NPE };
}

test('classifyPeer', () => {
  const { dom, NPE } = setup();
  assert.equal(NPE.classifyPeer(undefined), 'any');
  assert.equal(NPE.classifyPeer({}), 'any');
  assert.equal(NPE.classifyPeer({ ipBlock: { cidr: '10.0.0.0/8' } }), 'ipBlock');
  assert.equal(NPE.classifyPeer({ namespaceSelector: {} }), 'cluster');
  assert.equal(NPE.classifyPeer({ namespaceSelector: {}, podSelector: {} }), 'cluster');
  assert.equal(NPE.classifyPeer({ podSelector: { matchLabels: { a: 'b' } } }), 'sameNs');
  dom.window.close();
});

test('chipLabel — пример с kube-dns и остальные форматы', () => {
  const { dom, NPE } = setup();
  const dns = {
    namespaceSelector: { matchLabels: { 'kubernetes.io/metadata.name': 'kube-system' } },
    podSelector: { matchLabels: { 'k8s-app': 'kube-dns' } },
  };
  assert.equal(NPE.chipLabel(dns, 'default'), 'in NS kube-system pods k8s-app=kube-dns');
  assert.equal(NPE.chipLabel({ podSelector: { matchLabels: { role: 'frontend' } } }, 'default'), 'role=frontend');
  assert.equal(NPE.chipLabel({ podSelector: {} }, 'default'), 'all pods in namespace default');
  assert.equal(NPE.chipLabel(undefined, 'default'), 'Any traffic');
  assert.equal(NPE.chipLabel({ ipBlock: { cidr: '203.0.113.0/24', except: ['10.0.0.0/8'] } }, 'x'), '203.0.113.0/24 (except 10.0.0.0/8)');
  assert.equal(
    NPE.chipLabel({ podSelector: { matchLabels: { a: 'b' }, matchExpressions: [{ key: 'tier', operator: 'In', values: ['front', 'back'] }] } }, 'x'),
    'a=b; tier In front,back'
  );
  assert.equal(NPE.chipLabel({ namespaceSelector: {} }, 'x'), 'whole cluster');
  dom.window.close();
});

test('columnModel на богатой политике', () => {
  const { dom, NPE } = setup();
  const p = NPE.normalizePolicy(RICH_RAW).policy;
  const ing = NPE.columnModel(p, 'ingress');
  assert.equal(ing.mode, 'restricted');
  assert.equal(ing.denyAll, false);
  assert.equal(ing.chips.length, 2);
  assert.deepEqual(plain(ing.chips).map(c => c.zone), ['sameNs', 'ipBlock']);
  assert.equal(ing.chips[0].label, 'role=frontend');
  const egr = NPE.columnModel(p, 'egress');
  assert.equal(egr.chips.length, 1);
  assert.equal(egr.chips[0].zone, 'cluster');
  assert.equal(egr.chips[0].label, 'in NS kube-system pods k8s-app=kube-dns');
  dom.window.close();
});

test('columnModel: граневые случаи', () => {
  const { dom, NPE } = setup();
  const base = NPE.normalizePolicy(RICH_RAW).policy;
  const un = NPE.columnModel({ ...base, spec: { ...base.spec, policyTypes: [] } }, 'ingress');
  assert.equal(un.mode, 'unrestricted');
  assert.equal(un.hiddenRulesCount, 2);
  const deny = NPE.columnModel({ ...base, spec: { ...base.spec, policyTypes: ['Ingress'], ingress: [] } }, 'ingress');
  assert.equal(deny.denyAll, true);
  assert.deepEqual(plain(deny.chips), []);
  const noFrom = NPE.columnModel({ ...base, spec: { ...base.spec, policyTypes: ['Ingress'], ingress: [{ ports: [{ protocol: 'TCP', port: 80 }] }] } }, 'ingress');
  assert.equal(noFrom.chips.length, 1);
  assert.equal(noFrom.chips[0].zone, 'any');
  assert.equal(noFrom.chips[0].itemIdx, -1);
  const emptyRule = NPE.columnModel({ ...base, spec: { ...base.spec, policyTypes: ['Ingress'], ingress: [{}] } }, 'ingress');
  assert.equal(emptyRule.chips[0].zone, 'any');
  assert.equal(emptyRule.denyAll, false);
  dom.window.close();
});