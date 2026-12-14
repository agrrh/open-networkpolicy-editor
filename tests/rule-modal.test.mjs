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

// открыть меню шаблонов группы и вернуть его
function openTplMenu(dom, d, dir, zone) {
  click(dom, d.querySelector(`.add-rule-btn[data-dir="${dir}"][data-zone="${zone}"]`));
  const menu = d.querySelector('.rule-template-menu');
  assert.ok(menu, `меню шаблонов для ${dir}/${zone} открыто`);
  return menu;
}

function menuLabels(menu) {
  return [...menu.querySelectorAll('.tpl-item')].map(b => b.textContent);
}

function pickTpl(dom, d, label) {
  const btn = [...d.querySelectorAll('.rule-template-menu .tpl-item')].find(b => b.textContent === label);
  assert.ok(btn, `шаблон «${label}» есть в меню`);
  click(dom, btn);
  assert.ok(d.querySelector('#modal-rule').classList.contains('open'), `модалка открылась после «${label}»`);
}

test('меню «+ Add rule»: список шаблонов строго по группе', () => {
  const { dom, d } = setup();
  const cases = [
    ['ingress', 'outside', ['From any endpoint', 'From CIDR']],
    ['ingress', 'sameNs', ['From any pod', 'From specific pods']],
    ['ingress', 'cluster', ['From everything in the cluster', 'From specific namespace', 'From specific pods']],
    ['egress', 'outside', ['To any endpoint', 'To CIDR']],
    ['egress', 'sameNs', ['To any pod', 'To specific pods']],
    ['egress', 'cluster', ['To Kubernetes DNS', 'To everything in the cluster', 'To specific namespace', 'To specific pods']],
  ];
  for (const [dir, zone, labels] of cases) {
    const menu = openTplMenu(dom, d, dir, zone);
    assert.deepEqual(menuLabels(menu), labels, `${dir}/${zone}`);
    // клик вне меню закрывает
    click(dom, d.querySelector('.app-title'));
    assert.equal(d.querySelector('.rule-template-menu'), null, `меню ${dir}/${zone} закрыто кликом вне`);
  }
  // повторный клик по кнопке закрывает своё меню; Escape тоже
  openTplMenu(dom, d, 'ingress', 'outside');
  click(dom, d.querySelector('.add-rule-btn[data-dir="ingress"][data-zone="outside"]'));
  assert.equal(d.querySelector('.rule-template-menu'), null, 'toggle закрыл меню');
  openTplMenu(dom, d, 'ingress', 'outside');
  d.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.equal(d.querySelector('.rule-template-menu'), null, 'Escape закрыл меню');
  dom.window.close();
});

test('From any endpoint: пресет 0.0.0.0/0, без исключений, apply без портов', () => {
  const { dom, d, NPE } = setup();
  openTplMenu(dom, d, 'ingress', 'outside');
  pickTpl(dom, d, 'From any endpoint');
  assert.equal(d.querySelector('#modal-rule .peer-type').value, 'anyEndpoint');
  const note = d.querySelector('#modal-rule .peer-tpl-note');
  assert.ok(note && note.textContent.includes('0.0.0.0/0'), 'note показывает 0.0.0.0/0');
  assert.equal(d.querySelector('#modal-rule .btn-add-except'), null, 'кнопки исключений нет');
  click(dom, d.querySelector('#modal-rule .btn-apply'));
  const egrState = NPE.getState().spec;
  assert.deepEqual(plain(egrState.ingress[0].from[0]), { ipBlock: { cidr: '0.0.0.0/0' } });
  assert.ok(!('ports' in egrState.ingress[0]), 'пустая строка порта → без ports');
  dom.window.close();
});

test('From CIDR: cidr + исключения; чип в группе Outside', () => {
  const { dom, d, NPE } = setup();
  openTplMenu(dom, d, 'egress', 'outside');
  pickTpl(dom, d, 'To CIDR');
  assert.equal(d.querySelector('#modal-rule .peer-type').value, 'cidr');
  setVal(dom, d.querySelector('#modal-rule .peer-ipblock-cidr'), '192.0.2.0/24');
  click(dom, d.querySelector('#modal-rule .btn-add-except'));
  setVal(dom, d.querySelector('#modal-rule .peer-except-row input'), '192.0.2.0/28');
  // заполняем предложенную строку порта
  setVal(dom, d.querySelector('#modal-rule .port-row .port-num'), '443');
  setVal(dom, d.querySelector('#modal-rule .port-row .port-proto'), 'TCP');
  click(dom, d.querySelector('#modal-rule .btn-apply'));
  const egr = NPE.getState().spec.egress;
  assert.equal(egr.length, 1);
  assert.deepEqual(plain(egr[0].to[0]), { ipBlock: { cidr: '192.0.2.0/24', except: ['192.0.2.0/28'] } });
  assert.deepEqual(plain(egr[0].ports), [{ port: 443, protocol: 'TCP' }]);
  assert.equal(d.querySelector('.slice-card[data-dir="egress"][data-zone="outside"] .chip-label').textContent, '192.0.2.0/24 (except 192.0.2.0/28)');
  dom.window.close();
});

test('To Kubernetes DNS: пресет kube-system/kube-dns и порты 53 UDP+TCP', () => {
  const { dom, d, NPE } = setup();
  openTplMenu(dom, d, 'egress', 'cluster');
  pickTpl(dom, d, 'To Kubernetes DNS');
  const m = d.querySelector('#modal-rule');
  assert.equal(m.querySelector('.peer-type').value, 'k8sDns');
  const nsKey = [...m.querySelectorAll('.peer-labels .label-key')].find(i => i.value === 'kubernetes.io/metadata.name');
  assert.ok(nsKey, 'namespaceSelector предзаполнен kube-system');
  const nsVal = nsKey.closest('.label-row').querySelector('.label-val');
  assert.equal(nsVal.value, 'kube-system');
  const podKey = [...m.querySelectorAll('.peer-labels .label-key')].find(i => i.value === 'k8s-app');
  assert.ok(podKey, 'podSelector предзаполнен k8s-app');
  assert.equal(podKey.closest('.label-row').querySelector('.label-val').value, 'kube-dns');
  const rows = [...m.querySelectorAll('.port-row')];
  assert.equal(rows.length, 2, 'две строки портов предзаполнены');
  assert.equal(rows[0].querySelector('.port-num').value, '53');
  assert.equal(rows[0].querySelector('.port-proto').value, 'UDP');
  assert.equal(rows[1].querySelector('.port-num').value, '53');
  assert.equal(rows[1].querySelector('.port-proto').value, 'TCP');
  click(dom, d.querySelector('#modal-rule .btn-apply'));
  const rule = NPE.getState().spec.egress[0];
  assert.deepEqual(plain(rule.to[0]), {
    namespaceSelector: { matchLabels: { 'kubernetes.io/metadata.name': 'kube-system' } },
    podSelector: { matchLabels: { 'k8s-app': 'kube-dns' } },
  });
  assert.deepEqual(plain(rule.ports), [{ port: 53, protocol: 'UDP' }, { port: 53, protocol: 'TCP' }]);
  dom.window.close();
});

test('dropdown шаблонов ограничен группой; смена шаблона сбрасывает peer и порты', () => {
  const { dom, d, NPE } = setup();
  openTplMenu(dom, d, 'ingress', 'outside');
  pickTpl(dom, d, 'From CIDR');
  const sel = d.querySelector('#modal-rule .peer-type');
  assert.deepEqual([...sel.options].map(o => o.value), ['anyEndpoint', 'cidr'], 'только шаблоны группы Outside');
  setVal(dom, d.querySelector('#modal-rule .peer-ipblock-cidr'), '10.0.0.0/8');
  setVal(dom, sel, 'anyEndpoint');
  // peer сброшен пресетом, порт-строка сброшена в одну пустую
  assert.equal(d.querySelector('#modal-rule .peer-ipblock-cidr'), null, 'cidr-инпут исчез — anyEndpoint');
  const note = d.querySelector('#modal-rule .peer-tpl-note');
  assert.ok(note.textContent.includes('0.0.0.0/0'));
  const rows = [...d.querySelectorAll('#modal-rule .port-row')];
  assert.equal(rows.length, 1);
  assert.equal(rows[0].querySelector('.port-num').value, '', 'строка порта пустая');
  click(dom, d.querySelector('#modal-rule .btn-apply'));
  assert.deepEqual(plain(NPE.getState().spec.ingress[0].from[0]), { ipBlock: { cidr: '0.0.0.0/0' } });
  assert.ok(!('ports' in NPE.getState().spec.ingress[0]));
  dom.window.close();
});

test('In Namespace / In Cluster: состав редакторов по шаблону', () => {
  const { dom, d, NPE } = setup();
  // any pod: редактор podSelector
  openTplMenu(dom, d, 'ingress', 'sameNs');
  pickTpl(dom, d, 'From any pod');
  assert.equal(d.querySelector('#modal-rule .peer-type').value, 'anyPod');
  assert.equal(d.querySelectorAll('#modal-rule .peer-labels').length, 1, 'один редактор меток (podSelector)');
  click(dom, d.querySelector('#modal-rule .btn-cancel'));
  // specific namespace: только ns-редактор, без pod
  openTplMenu(dom, d, 'ingress', 'cluster');
  pickTpl(dom, d, 'From specific namespace');
  assert.equal(d.querySelectorAll('#modal-rule .peer-labels').length, 1, 'только ns-редактор');
  assert.equal(d.querySelector('#modal-rule .peer-pod-check'), null, 'чекбокса specific podSelector больше нет');
  click(dom, d.querySelector('#modal-rule .btn-cancel'));
  // specific pods (cluster): ns + pod редакторы
  openTplMenu(dom, d, 'ingress', 'cluster');
  pickTpl(dom, d, 'From specific pods');
  assert.equal(d.querySelectorAll('#modal-rule .peer-labels').length, 2, 'ns + pod редакторы');
  // everything: без редакторов, только note
  click(dom, d.querySelector('#modal-rule .btn-cancel'));
  openTplMenu(dom, d, 'ingress', 'cluster');
  pickTpl(dom, d, 'From everything in the cluster');
  assert.equal(d.querySelectorAll('#modal-rule .peer-labels').length, 0, 'у everything нет редакторов');
  click(dom, d.querySelector('#modal-rule .btn-apply'));
  assert.deepEqual(plain(NPE.getState().spec.ingress[0].from[0]), { namespaceSelector: {}, podSelector: {} });
  dom.window.close();
});

test('редактирование чипа: шаблон выводится из peer (RICH)', () => {
  const { dom, d, NPE } = setup();
  seedRich({ d, NPE });
  // egress cluster kube-dns → k8sDns
  click(dom, d.querySelector('.slice-card[data-dir="egress"][data-zone="cluster"] .chip-edit'));
  let m = d.querySelector('#modal-rule');
  assert.equal(m.querySelector('.peer-type').value, 'k8sDns', 'kube-dns-форма распознана');
  const podKey = [...m.querySelectorAll('.peer-labels .label-key')].find(i => i.value === 'k8s-app');
  assert.ok(podKey, 'редакторы редактируемы');
  setVal(dom, podKey.closest('.label-row').querySelector('.label-val'), 'core-dns');
  click(dom, d.querySelector('#modal-rule .btn-apply'));
  assert.equal(NPE.getState().spec.egress[0].to[0].podSelector.matchLabels['k8s-app'], 'core-dns');
  assert.equal(d.querySelector('.slice-card[data-dir="egress"][data-zone="cluster"] .chip-label').textContent, 'in NS kube-system pods k8s-app=core-dns');
  // ingress sameNs role=frontend → specificPods (sameNs)
  click(dom, d.querySelector('.slice-card[data-dir="ingress"][data-zone="sameNs"] .chip-edit'));
  m = d.querySelector('#modal-rule');
  assert.equal(m.querySelector('.peer-type').value, 'specificPods');
  // ingress outside 203.0.113.0/24 → cidr
  click(dom, d.querySelector('.slice-card[data-dir="ingress"][data-zone="outside"] .chip-edit'));
  m = d.querySelector('#modal-rule');
  assert.equal(m.querySelector('.peer-type').value, 'cidr');
  dom.window.close();
});

test('легаси peer «any» сохраняется при редактировании правила', () => {
  const { dom, d, NPE } = setup();
  NPE.setState(NPE.normalizePolicy({
    metadata: { name: 't' },
    spec: { policyTypes: ['Ingress'], ingress: [{ from: [{ podSelector: { matchLabels: { a: 'b' } } }, {}] }] },
  }).policy);
  click(dom, d.querySelector('.slice-card[data-dir="ingress"][data-zone="sameNs"] .chip-edit'));
  const items = d.querySelectorAll('#modal-rule .peer-item');
  assert.equal(items.length, 2, 'оба peer в модалке');
  const sel = items[1].querySelector('.peer-type');
  assert.equal(sel.value, 'any', 'пустой peer — тип any');
  assert.ok([...sel.options].some(o => o.value === 'any'), 'опция Any traffic присутствует');
  click(dom, d.querySelector('#modal-rule .btn-apply'));
  assert.deepEqual(plain(NPE.getState().spec.ingress[0].from), [{ podSelector: { matchLabels: { a: 'b' } } }, {}]);
  dom.window.close();
});

test('валидация блокирует apply', () => {
  const { dom, d, NPE } = setup();
  const before = JSON.stringify(NPE.getState());
  openTplMenu(dom, d, 'ingress', 'outside');
  pickTpl(dom, d, 'From CIDR');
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
  openTplMenu(dom, d, 'ingress', 'sameNs');
  pickTpl(dom, d, 'From specific pods');
  setVal(dom, d.querySelector('#modal-rule .peer-labels .label-key'), 'app');
  setVal(dom, d.querySelector('#modal-rule .peer-labels .label-val'), 'web');
  click(dom, d.querySelector('#modal-rule .btn-apply'));
  assert.ok(NPE.getState().spec.policyTypes.includes('Ingress'));
  assert.deepEqual(plain(NPE.getState().spec.ingress[0].from[0].podSelector), { matchLabels: { app: 'web' } });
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

test('esc закрывает без применения; add-peer добавляет peer из группы', () => {
  const { dom, d, NPE } = setup();
  seedRich({ d, NPE });
  openTplMenu(dom, d, 'egress', 'sameNs');
  pickTpl(dom, d, 'To any pod');
  click(dom, d.querySelector('#modal-rule .btn-add-peer'));
  assert.equal(d.querySelectorAll('#modal-rule .peer-item').length, 2, 'add-peer добавил peer');
  d.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.ok(!d.querySelector('#modal-rule').classList.contains('open'));
  assert.equal(NPE.getState().spec.egress.length, 1);
  dom.window.close();
});

test('удаление peer-item внутри модалки (смешанные зоны легаси-правила)', () => {
  const { dom, d, NPE } = setup();
  NPE.setState(NPE.normalizePolicy({ metadata: { name: 't' }, spec: { policyTypes: ['Ingress'], ingress: [ { from: [ { podSelector: { matchLabels: { a: 'b' } } }, { ipBlock: { cidr: '10.0.0.0/8' } } ] } ] } }).policy);
  click(dom, d.querySelector('.slice-card[data-dir="ingress"][data-zone="sameNs"] .chip-edit'));
  assert.equal(d.querySelectorAll('#modal-rule .peer-item').length, 2);
  click(dom, d.querySelectorAll('#modal-rule .peer-del')[1]);
  click(dom, d.querySelector('#modal-rule .btn-apply'));
  assert.deepEqual(plain(NPE.getState().spec.ingress[0].from), [{ podSelector: { matchLabels: { a: 'b' } } }]);
  dom.window.close();
});