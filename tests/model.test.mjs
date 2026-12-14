import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from './harness.mjs';
import { plain } from './helpers.mjs';
import { RICH_RAW } from './fixtures.mjs';

function setup() {
  const dom = loadApp();
  return { dom, NPE: dom.window.NPE };
}

test('пример — untitled-policy без правил', () => {
  const { dom, NPE } = setup();
  const p = NPE.createSamplePolicy();
  assert.equal(p.apiVersion, 'networking.k8s.io/v1');
  assert.equal(p.kind, 'NetworkPolicy');
  assert.equal(p.metadata.name, 'untitled-policy');
  assert.equal(p.metadata.namespace, 'your-namespace');
  assert.deepEqual(plain(p.spec.podSelector), {});
  assert.deepEqual(plain(p.spec.policyTypes), []);
  assert.ok(!('ingress' in p.spec), 'у примера нет ingress');
  assert.ok(!('egress' in p.spec), 'у примера нет egress');
  // дамп совпадает с эталонным примером из требования
  const yaml = NPE.policyToYaml(p);
  assert.equal(yaml, [
    'apiVersion: networking.k8s.io/v1',
    'kind: NetworkPolicy',
    'metadata:',
    '  name: untitled-policy',
    '  namespace: your-namespace',
    'spec:',
    '  podSelector: {}',
    '  policyTypes: []',
    '',
  ].join('\n'));
  dom.window.close();
});

test('normalize заполняет дефолты и режет пустые контейнеры', () => {
  const { dom, NPE } = setup();
  const r = NPE.normalizePolicy({ spec: { podSelector: { matchLabels: {} } } });
  assert.equal(r.ok, true);
  assert.equal(r.policy.apiVersion, 'networking.k8s.io/v1');
  assert.equal(r.policy.kind, 'NetworkPolicy');
  assert.equal(r.policy.metadata.name, '');
  assert.deepEqual(Object.keys(r.policy.spec.podSelector), []);
  dom.window.close();
});

test('normalize сохраняет неизвестные поля', () => {
  const { dom, NPE } = setup();
  const raw = { metadata: { name: 'x', labels: { team: 'web' } }, spec: { foo: 1, ingress: [{ bar: true, from: [] }] } };
  const p = NPE.normalizePolicy(raw).policy;
  assert.equal(p.metadata.labels.team, 'web');
  assert.equal(p.spec.foo, 1);
  assert.equal(p.spec.ingress[0].bar, true);
  dom.window.close();
});

test('normalize отвергает чужие kind/apiVersion и битые формы', () => {
  const { dom, NPE } = setup();
  assert.equal(NPE.normalizePolicy({ kind: 'CiliumNetworkPolicy' }).ok, false);
  assert.equal(NPE.normalizePolicy({ apiVersion: 'v2' }).ok, false);
  assert.equal(NPE.normalizePolicy({ spec: { ingress: 'x' } }).ok, false);
  assert.equal(NPE.normalizePolicy({ spec: { ingress: [{ from: [{ ipBlock: {} }] }] } }).ok, false);
  dom.window.close();
});

test('validate ловит семантику', () => {
  const { dom, NPE } = setup();
  const base = NPE.normalizePolicy(RICH_RAW).policy;
  assert.deepEqual(plain(NPE.validatePolicy(base)), []);

  const bad = JSON.parse(JSON.stringify(base));
  bad.spec.ingress[0].ports[0].port = 0;
  assert.ok(NPE.validatePolicy(bad).some(e => e.includes('ingress[0].ports[0].port')));

  bad.spec.ingress[0].ports[0].port = 8080;
  bad.spec.ingress[0].ports[0].endPort = 100;
  assert.ok(NPE.validatePolicy(bad).length > 0);

  const named = JSON.parse(JSON.stringify(base));
  named.spec.ingress[0].ports = [{ port: 'http', endPort: 1 }];
  assert.ok(NPE.validatePolicy(named).some(e => e.includes('endPort requires numeric port')));

  const expr = JSON.parse(JSON.stringify(base));
  expr.spec.podSelector.matchExpressions = [{ key: 'a', operator: 'Exists', values: ['x'] }];
  assert.ok(NPE.validatePolicy(expr).length > 0);

  const cidr = JSON.parse(JSON.stringify(base));
  cidr.spec.ingress[1].from[0].ipBlock.cidr = 'not-a-cidr';
  assert.ok(NPE.validatePolicy(cidr).length > 0);
  dom.window.close();
});