import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from './harness.mjs';
import { plain } from './helpers.mjs';

function click(dom, el) {
  el.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
}

function setVal(el, v) {
  el.value = v;
  el.dispatchEvent(new el.ownerDocument.defaultView.Event('input', { bubbles: true }));
  el.dispatchEvent(new el.ownerDocument.defaultView.Event('change', { bubbles: true }));
}

// Открывает модалку правила ingress (меню шаблонов → «From CIDR») с cidr 192.0.2.0/24.
function openIngressRule(dom) {
  const d = dom.window.document;
  d.querySelector('.slice-card[data-dir="ingress"][data-zone="outside"] .add-rule-btn')
    .dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
  const tpl = [...d.querySelectorAll('.rule-template-menu .tpl-item')].find(b => b.textContent === 'From CIDR');
  assert.ok(tpl, 'шаблон «From CIDR» в меню');
  tpl.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
  d.querySelector('.peer-ipblock-cidr').value = '192.0.2.0/24';
  d.querySelector('.peer-ipblock-cidr').dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  return d.querySelector('#modal-rule');
}

test('живой YAML: поле всегда видно и отражает state', () => {
  const dom = loadApp();
  const d = dom.window.document;
  const yaml = d.querySelector('#yaml-text');
  assert.ok(yaml, 'textarea #yaml-text должна существовать');
  assert.match(yaml.value, /name: untitled-policy/);
  // правка в state видна в YAML
  dom.window.NPE.setState(dom.window.NPE.normalizePolicy({ metadata: { name: 'изменено-имя' }, spec: {} }).policy);
  assert.match(d.querySelector('#yaml-text').value, /name: изменено-имя/);
  dom.window.close();
});

test('живой YAML: правка YAML меняет state и визуализацию', () => {
  const dom = loadApp();
  const d = dom.window.document;
  const yaml = d.querySelector('#yaml-text');
  const text = yaml.value.replace('name: untitled-policy', 'name: из-yaml');
  setVal(yaml, text);
  assert.equal(dom.window.NPE.getState().metadata.name, 'из-yaml');
  assert.equal(d.querySelector('#pod-name').textContent, 'из-yaml');
  dom.window.close();
});

test('живой YAML: битый YAML не ломает state и визуализацию', () => {
  const dom = loadApp();
  const d = dom.window.document;
  const before = JSON.stringify(dom.window.NPE.getState());
  const beforePod = d.querySelector('#pod-name').textContent;
  setVal(d.querySelector('#yaml-text'), '{{[[');
  assert.equal(JSON.stringify(dom.window.NPE.getState()), before, 'state не должен меняться');
  assert.equal(d.querySelector('#pod-name').textContent, beforePod, 'визуализация не должна ломаться');
  assert.ok(d.querySelector('#yaml-error').textContent.length > 0, 'ошибка видна');
  // после восстановления валидного YAML состояние снова синкается
  const fixed = dom.window.NPE.policyToYaml(dom.window.NPE.getState());
  setVal(d.querySelector('#yaml-text'), fixed);
  assert.equal(d.querySelector('#yaml-error').textContent, '');
  dom.window.close();
});

test('живой YAML: debounce обновляет URL', async () => {
  const dom = loadApp();
  const d = dom.window.document;
  setVal(d.querySelector('#yaml-text'), d.querySelector('#yaml-text').value.replace('name: untitled-policy', 'name: url-sync'));
  await new Promise(r => setTimeout(r, 400));
  const np = new URL(dom.window.location.href).searchParams.get('np');
  assert.ok(np, 'np-параметр должен обновиться');
  const decoded = dom.window.NPE.yamlToPolicy(dom.window.NPE.fromBase64Url(np));
  assert.equal(decoded.policy.metadata.name, 'url-sync');
  dom.window.close();
});

test('правило без портов: ключ ports не создаётся', () => {
  const dom = loadApp();
  const d = dom.window.document;
  openIngressRule(dom);
  click(dom, d.querySelector('#modal-rule .btn-apply'));
  const st = dom.window.NPE.getState();
  const rule = st.spec.ingress[st.spec.ingress.length - 1];
  assert.ok(!('ports' in rule), 'у правила без портов не должно быть ключа ports, получено: ' + JSON.stringify(rule.ports));
  // YAML отражает отсутствие портов и нигде нет port: 0
  const yamlText = d.querySelector('#yaml-text').value;
  assert.ok(!/port: 0\b/.test(yamlText), 'в YAML не должно быть port: 0');
  dom.window.close();
});

test('правило с портами: числовые port/protocol сохраняются', () => {
  const dom = loadApp();
  const d = dom.window.document;
  openIngressRule(dom);
  // чекбокса «All ports» нет: предлагаем одну пустую строку и заполняем её
  assert.equal(d.querySelector('#modal-rule .ports-all'), null, 'чекбокса All ports больше нет');
  assert.equal(d.querySelectorAll('#modal-rule .port-row').length, 1, 'одна предложенная пустая строка');
  setVal(d.querySelector('.port-num'), '9000');
  setVal(d.querySelector('.port-proto'), 'UDP');
  click(dom, d.querySelector('#modal-rule .btn-apply'));
  const st = dom.window.NPE.getState();
  const rule = st.spec.ingress[st.spec.ingress.length - 1];
  assert.deepEqual(plain(rule.ports), [{ port: 9000, protocol: 'UDP' }]);
  // YAML синхронизирован
  assert.match(d.querySelector('#yaml-text').value, /port: 9000/);
  dom.window.close();
});

test('endPort без port блокирует применение', () => {
  const dom = loadApp();
  const d = dom.window.document;
  openIngressRule(dom);
  setVal(d.querySelector('#modal-rule .port-row .port-end'), '9000'); // port пуст, строка «заполнена»
  click(dom, d.querySelector('#modal-rule .btn-apply'));
  assert.ok(d.querySelector('#modal-rule').classList.contains('open'), 'модалка остаётся открыта');
  assert.ok(d.querySelector('#modal-rule .modal-errors').textContent.length > 0, 'ошибка показана');
  dom.window.close();
});

test('стррока порта только с protocol блокирует применение', () => {
  const dom = loadApp();
  const d = dom.window.document;
  openIngressRule(dom);
  setVal(d.querySelector('#modal-rule .port-row .port-proto'), 'TCP'); // port пуст
  click(dom, d.querySelector('#modal-rule .btn-apply'));
  assert.ok(d.querySelector('#modal-rule').classList.contains('open'));
  assert.ok(d.querySelector('#modal-rule .modal-errors').textContent.length > 0, 'ошибка показана');
  dom.window.close();
});

test('живой YAML: модалка правила по-прежнему работает поверх', () => {
  const dom = loadApp();
  const d = dom.window.document;
  click(dom, d.querySelector('.slice-card[data-dir="egress"][data-zone="cluster"] .add-rule-btn'));
  assert.ok(d.querySelector('.rule-template-menu'), 'клик по «+ Add rule» открыл меню шаблонов');
  const tpl = d.querySelector('.rule-template-menu .tpl-item');
  click(dom, tpl);
  assert.ok(d.querySelector('#modal-rule').classList.contains('open'));
  click(dom, d.querySelector('#modal-rule .btn-cancel'));
  assert.ok(!d.querySelector('#modal-rule').classList.contains('open'));
  dom.window.close();
});

test('кнопка YAML убрана, панель всегда видна', () => {
  const dom = loadApp();
  const d = dom.window.document;
  assert.equal(d.querySelector('#btn-yaml'), null, 'кнопка YAML не нужна — панель постоянная');
  assert.equal(d.querySelector('#modal-yaml'), null, 'YAML-модалка больше не создаётся');
  dom.window.close();
});

test('focus-guard: невалидный черновик не перезаписывается state и blur', () => {
  const dom = loadApp();
  const d = dom.window.document;
  const ta = d.querySelector('#yaml-text');
  ta.focus();
  setVal(ta, '{{[[');
  dom.window.NPE.setState(dom.window.NPE.createSamplePolicy());
  assert.equal(ta.value, '{{[[', 'во время фокуса панель не перезаписывается');
  ta.blur();
  assert.equal(ta.value, '{{[[', 'невалидный черновик сохраняется при blur');
  assert.ok(!d.querySelector('#yaml-error').hidden, 'ошибка осталась видимой');
  dom.window.close();
});

test('blur с валидным YAML нормализует до канонического', () => {
  const dom = loadApp();
  const d = dom.window.document;
  const ta = d.querySelector('#yaml-text');
  const H = dom.window.NPE;
  const canonical = H.policyToYaml(H.getState());
  ta.focus();
  ta.value = canonical.replace('name: untitled-policy', 'name:    после-blur   ');
  ta.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  assert.equal(H.getState().metadata.name, 'после-blur');
  ta.blur();
  assert.equal(ta.value, H.policyToYaml(H.getState()), 'после blur — канонический дамп');
  dom.window.close();
});

test('e2e: round-trip через URL сохраняется с живой YAML-панелью', () => {
  const dom = loadApp();
  const H = dom.window.NPE;
  H.setState(H.normalizePolicy({ metadata: { name: 'roundtrip-2' }, spec: {} }).policy);
  H.syncUrlNow();
  const np = new URL(dom.window.location.href).searchParams.get('np');
  const dom2 = loadApp({ query: '?np=' + encodeURIComponent(np) });
  assert.equal(dom2.window.NPE.getState().metadata.name, 'roundtrip-2');
  assert.match(dom2.window.document.querySelector('#yaml-text').value, /name: roundtrip-2/);
  dom2.window.close();
  dom.window.close();
});
