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

test('peerSigns — признаки пиллами с префиксами: namespace/pod/cidr/!cidr', () => {
  const { dom, NPE } = setup();
  const dns = {
    namespaceSelector: { matchLabels: { 'kubernetes.io/metadata.name': 'kube-system' } },
    podSelector: { matchLabels: { 'k8s-app': 'kube-dns' } },
  };
  assert.deepEqual(plain(NPE.peerSigns(dns)), ['namespace:kube-system', 'pod:k8s-app=kube-dns']);
  assert.deepEqual(plain(NPE.peerSigns({ podSelector: { matchLabels: { role: 'frontend' } } })), ['pod:role=frontend']);
  // пустой podSelector (anyPod / everything) — pod:any
  assert.deepEqual(plain(NPE.peerSigns({ podSelector: {} })), ['pod:any']);
  // легаси/пустые peer'ов нет признаков
  assert.deepEqual(plain(NPE.peerSigns(undefined)), []);
  assert.deepEqual(plain(NPE.peerSigns({})), []);
  // cidr и исключения
  assert.deepEqual(plain(NPE.peerSigns({ ipBlock: { cidr: '10.0.0.0/8' } })), ['cidr:10.0.0.0/8']);
  assert.deepEqual(plain(NPE.peerSigns({ ipBlock: { cidr: '203.0.113.0/24', except: ['10.0.0.0/8'] } })), ['cidr:203.0.113.0/24', '!cidr:10.0.0.0/8']);
  // выражения pod-селектора: In/NotIn/Exists/DoesNotExist
  assert.deepEqual(plain(NPE.peerSigns({ podSelector: { matchLabels: { a: 'b' }, matchExpressions: [
    { key: 'tier', operator: 'In', values: ['front', 'back'] },
    { key: 'env', operator: 'NotIn', values: ['dev'] },
    { key: 'debug', operator: 'Exists' },
    { key: 'tmp', operator: 'DoesNotExist' },
  ] } })), ['pod:a=b', 'pod:tier in [front,back]', 'pod:env notin [dev]', 'pod:debug exists', 'pod:tmp !exists']);
  // пустой namespace-селектор (specificNamespace/everything) — namespace:any
  assert.deepEqual(plain(NPE.peerSigns({ namespaceSelector: {} })), ['namespace:any']);
  assert.deepEqual(plain(NPE.peerSigns({ namespaceSelector: {}, podSelector: {} })), ['namespace:any', 'pod:any']);
  // метка имени неймспейса без ключа; прочие метки и выражения namespace-селектора
  assert.deepEqual(plain(NPE.peerSigns({ namespaceSelector: { matchLabels: { env: 'prod', 'kubernetes.io/metadata.name': 'staging' } } })), ['namespace:env=prod', 'namespace:staging']);
  assert.deepEqual(plain(NPE.peerSigns({ namespaceSelector: { matchExpressions: [{ key: 'tier', operator: 'In', values: ['a', 'b'] }] } })), ['namespace:tier in [a,b]']);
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
  assert.deepEqual(plain(ing.chips[0].signs), ['pod:role=frontend']);
  const egr = NPE.columnModel(p, 'egress');
  assert.equal(egr.chips.length, 1);
  assert.equal(egr.chips[0].zone, 'cluster');
  assert.deepEqual(plain(egr.chips[0].signs), ['namespace:kube-system', 'pod:k8s-app=kube-dns']);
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