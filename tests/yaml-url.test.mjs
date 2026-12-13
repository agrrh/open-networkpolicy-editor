import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from './harness.mjs';
import { plain } from './helpers.mjs';
import { RICH_RAW } from './fixtures.mjs';

function setup() {
  const dom = loadApp();
  return { dom, NPE: dom.window.NPE };
}

test('yaml round-trip сохраняет политику и неизвестные поля', () => {
  const { dom, NPE } = setup();
  const p = NPE.normalizePolicy(RICH_RAW).policy;
  p.metadata.labels = { team: 'web' };
  const y = NPE.policyToYaml(p);
  assert.match(y, /name: allow-web-and-dns/);
  assert.match(y, /k8s-app: kube-dns/);
  const back = NPE.yamlToPolicy(y);
  assert.equal(back.ok, true);
  assert.deepEqual(plain(back.policy), plain(p));
  dom.window.close();
});

test('yamlToPolicy на мусоре', () => {
  const { dom, NPE } = setup();
  assert.equal(NPE.yamlToPolicy('').ok, false);
  assert.equal(NPE.yamlToPolicy('[]').ok, false);
  assert.equal(NPE.yamlToPolicy('{{[').ok, false);
  dom.window.close();
});

test('base64url юникод-стойкий', () => {
  const { dom, NPE } = setup();
  const s = 'имя: веб-приложение ✓';
  assert.equal(NPE.fromBase64Url(NPE.toBase64Url(s)), s);
  assert.equal(NPE.fromBase64Url('!!!bad!!!'), null);
  const std = Buffer.from('abc').toString('base64');
  assert.equal(NPE.fromBase64Url(std), 'abc');
  dom.window.close();
});

test('buildShareUrl сохраняет прочие параметры', () => {
  const { dom, NPE } = setup();
  const p = NPE.createSamplePolicy();
  const u = new URL(NPE.buildShareUrl('http://localhost/index.html?a=1', p), 'http://localhost/');
  assert.equal(u.searchParams.get('a'), '1');
  const yaml = NPE.fromBase64Url(u.searchParams.get('np'));
  assert.equal(NPE.yamlToPolicy(yaml).ok, true);
  assert.deepEqual(plain(NPE.yamlToPolicy(yaml).policy), plain(p));
  dom.window.close();
});

test('readPolicyFromSearch', () => {
  const { dom, NPE } = setup();
  assert.equal(NPE.readPolicyFromSearch('').absent, true);
  assert.equal(NPE.readPolicyFromSearch('?np=zz!!').ok, false);
  const p = NPE.createSamplePolicy();
  const np = encodeURIComponent(NPE.toBase64Url(NPE.policyToYaml(p)));
  const r = NPE.readPolicyFromSearch('?np=' + np);
  assert.equal(r.ok, true);
  assert.deepEqual(plain(r.policy), plain(p));
  dom.window.close();
});

test('bootstrap: валидный np восстанавливает политику', () => {
  const src = setup();
  const p = src.NPE.createSamplePolicy();
  const np = encodeURIComponent(src.NPE.toBase64Url(src.NPE.policyToYaml(p)));
  src.dom.window.close();
  const dom = loadApp({ query: '?np=' + np });
  assert.deepEqual(plain(dom.window.NPE.getState()), plain(p));
  dom.window.close();
});

test('bootstrap: мусор в np → баннер и sample', () => {
  const dom = loadApp({ query: '?np=%%%broken%%%' });
  const d = dom.window.document;
  assert.match(d.querySelector('#url-error').textContent, /Failed to load the policy from the link:/);
  assert.equal(dom.window.NPE.getState().metadata.name, 'untitled-policy');
  dom.window.close();
});

test('syncUrlNow кладёт np в адрес', () => {
  const dom = loadApp();
  const w = dom.window;
  w.NPE.setState(w.NPE.createSamplePolicy());
  w.NPE.syncUrlNow();
  const np = new URL(w.location.href).searchParams.get('np');
  assert.ok(np && np.length > 10);
  dom.window.close();
});