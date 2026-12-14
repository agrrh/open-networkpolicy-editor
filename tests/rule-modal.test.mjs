import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from './harness.mjs';
import { plain } from './helpers.mjs';
import { RICH_RAW } from './fixtures.mjs';

const PORTS_PH = '80/tcp, 443/tcp, 27015/udp, metrics';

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

const modal = d => d.querySelector('#modal-rule');
const portsText = d => modal(d).querySelector('.ports-text');
const addPeerVisible = d => {
  const b = modal(d).querySelector('.btn-add-peer');
  return !!b && !b.hidden;
};
const subheads = d => [...modal(d).querySelectorAll('.peer-subhead')].map(s => s.textContent);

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

test('From any endpoint: без выбора sources, порты текстом, apply без портов', () => {
  const { dom, d, NPE } = setup();
  openTplMenu(dom, d, 'ingress', 'outside');
  pickTpl(dom, d, 'From any endpoint');
  const m = modal(d);
  assert.equal(m.querySelector('.peer-type'), null, 'выбора варианта (dropdown) нет');
  assert.equal(m.querySelector('.peer-head'), null, 'у одиночного фиксированного peer нет шапки');
  assert.equal(addPeerVisible(d), false, 'у фиксированного шаблона нет Add source');
  const note = m.querySelector('.peer-tpl-note');
  assert.ok(note && note.textContent.includes('0.0.0.0/0'), 'note показывает 0.0.0.0/0');
  assert.equal(portsText(d).placeholder, PORTS_PH, 'placeholder портов показывает формат');
  click(dom, m.querySelector('.btn-apply'));
  const st = NPE.getState().spec;
  assert.deepEqual(plain(st.ingress[0].from[0]), { ipBlock: { cidr: '0.0.0.0/0' } });
  assert.ok(!('ports' in st.ingress[0]), 'пустое поле портов → без ports');
  dom.window.close();
});

test('From CIDR: cidr + исключения; порты текстом; чип в группе Outside', () => {
  const { dom, d, NPE } = setup();
  openTplMenu(dom, d, 'egress', 'outside');
  pickTpl(dom, d, 'To CIDR');
  assert.equal(modal(d).querySelector('.peer-type'), null, 'выбора варианта нет');
  setVal(dom, d.querySelector('#modal-rule .peer-ipblock-cidr'), '192.0.2.0/24');
  click(dom, d.querySelector('#modal-rule .btn-add-except'));
  setVal(dom, d.querySelector('#modal-rule .peer-except-row input'), '192.0.2.0/28');
  setVal(dom, portsText(d), '443/TCP');
  click(dom, d.querySelector('#modal-rule .btn-apply'));
  const egr = NPE.getState().spec.egress;
  assert.equal(egr.length, 1);
  assert.deepEqual(plain(egr[0].to[0]), { ipBlock: { cidr: '192.0.2.0/24', except: ['192.0.2.0/28'] } });
  assert.deepEqual(plain(egr[0].ports), [{ port: 443, protocol: 'TCP' }]);
  const signs = [...d.querySelector('.slice-card[data-dir="egress"][data-zone="outside"] .chip').querySelectorAll('.chip-sign')].map(e => e.textContent);
  assert.deepEqual(signs, ['cidr:192.0.2.0/24', '!cidr:192.0.2.0/28']);
  dom.window.close();
});

test('To Kubernetes DNS: пресеты, подзаголовки, порты текстом 53/udp+53/tcp', () => {
  const { dom, d, NPE } = setup();
  openTplMenu(dom, d, 'egress', 'cluster');
  pickTpl(dom, d, 'To Kubernetes DNS');
  const m = modal(d);
  assert.equal(m.querySelector('.peer-type'), null, 'выбора варианта нет');
  assert.deepEqual(subheads(d), ['Namespace', 'Pods'], 'подзаголовки namespace и pods');
  const nsKey = [...m.querySelectorAll('.peer-labels .label-key')].find(i => i.value === 'kubernetes.io/metadata.name');
  assert.ok(nsKey, 'namespaceSelector предзаполнен');
  assert.equal(nsKey.closest('.label-row').querySelector('.label-val').value, 'kube-system');
  const podKey = [...m.querySelectorAll('.peer-labels .label-key')].find(i => i.value === 'k8s-app');
  assert.ok(podKey, 'podSelector предзаполнен');
  assert.equal(podKey.closest('.label-row').querySelector('.label-val').value, 'kube-dns');
  assert.equal(portsText(d).value, '53/udp, 53/tcp', 'порты предзаполнены текстом');
  click(dom, m.querySelector('.btn-apply'));
  const rule = NPE.getState().spec.egress[0];
  assert.deepEqual(plain(rule.to[0]), {
    namespaceSelector: { matchLabels: { 'kubernetes.io/metadata.name': 'kube-system' } },
    podSelector: { matchLabels: { 'k8s-app': 'kube-dns' } },
  });
  assert.deepEqual(plain(rule.ports), [{ port: 53, protocol: 'UDP' }, { port: 53, protocol: 'TCP' }]);
  dom.window.close();
});

test('порты: одно текстовое поле парсит «80/tcp, metrics»', () => {
  const { dom, d, NPE } = setup();
  openTplMenu(dom, d, 'ingress', 'outside');
  pickTpl(dom, d, 'From CIDR');
  assert.equal(modal(d).querySelector('.peer-type'), null, 'смены варианта в модалке больше нет');
  assert.equal(modal(d).querySelector('.btn-add-port'), null, 'кнопки Add port/строк портов нет');
  assert.equal(modal(d).querySelectorAll('.port-row').length, 0, 'строк портов нет');
  setVal(dom, d.querySelector('#modal-rule .peer-ipblock-cidr'), '192.0.2.0/24');
  setVal(dom, portsText(d), '80/tcp, metrics');
  click(dom, d.querySelector('#modal-rule .btn-apply'));
  assert.deepEqual(plain(NPE.getState().spec.ingress[0].ports), [{ port: 80, protocol: 'TCP' }, { port: 'metrics' }]);
  dom.window.close();
});

test('битый токен в портах блокирует apply', () => {
  const { dom, d, NPE } = setup();
  const before = JSON.stringify(NPE.getState());
  openTplMenu(dom, d, 'ingress', 'outside');
  pickTpl(dom, d, 'From CIDR');
  for (const bad of ['80/bogus', '70000/tcp', '80/tcp/x']) {
    setVal(dom, portsText(d), bad);
    click(dom, d.querySelector('#modal-rule .btn-apply'));
    assert.ok(modal(d).classList.contains('open'), `«${bad}» — модалка остаётся открыта`);
    assert.ok(modal(d).querySelector('.modal-errors').textContent.length > 0, `«${bad}» — ошибка показана`);
  }
  assert.equal(JSON.stringify(NPE.getState()), before, 'state не изменился');
  click(dom, d.querySelector('#modal-rule .btn-cancel'));
  dom.window.close();
});

test('In Namespace / In Cluster: состав редакторов по шаблону', () => {
  const { dom, d, NPE } = setup();
  // any pod: секция выбора pod-ов убрана, только note; нет Add source
  openTplMenu(dom, d, 'ingress', 'sameNs');
  pickTpl(dom, d, 'From any pod');
  assert.equal(modal(d).querySelectorAll('.peer-labels').length, 0, 'секции выбора pod-ов нет');
  const note = modal(d).querySelector('.peer-tpl-note');
  assert.ok(note && /any pod/i.test(note.textContent), 'note про any pod');
  assert.equal(addPeerVisible(d), false, 'у фиксированного шаблона нет Add source');
  click(dom, d.querySelector('#modal-rule .btn-cancel'));
  // specific namespace: только ns-редактор с тайтлом «Namespace»
  openTplMenu(dom, d, 'ingress', 'cluster');
  pickTpl(dom, d, 'From specific namespace');
  assert.equal(modal(d).querySelectorAll('.peer-labels').length, 1, 'только ns-редактор');
  assert.deepEqual(subheads(d), ['Namespace'], 'подзаголовок Namespace — выбор неймспейса');
  assert.equal(addPeerVisible(d), true, 'у редактируемого шаблона Add source есть');
  click(dom, d.querySelector('#modal-rule .btn-cancel'));
  // specific pods (cluster): ns + pod редакторы + подзаголовки + placeholder-ы
  openTplMenu(dom, d, 'ingress', 'cluster');
  pickTpl(dom, d, 'From specific pods');
  assert.equal(modal(d).querySelectorAll('.peer-labels').length, 2, 'ns + pod редакторы');
  assert.deepEqual(subheads(d), ['Namespace', 'Pods'], 'подзаголовки где namespace, а где pod');
  const lk = modal(d).querySelector('.peer-labels .label-key');
  assert.equal(lk.placeholder, 'app', 'placeholder ключа метки');
  assert.equal(lk.closest('.label-row').querySelector('.label-val').placeholder, 'frontend', 'placeholder значения метки');
  assert.equal(modal(d).querySelector('.expr-key').placeholder, 'app', 'placeholder ключа выражения');
  assert.equal(modal(d).querySelector('.expr-values').placeholder, 'e.g. frontend, backend', 'placeholder значений выражения');
  click(dom, d.querySelector('#modal-rule .btn-cancel'));
  // sameNs specific pods: единственный подзаголовок Pods
  openTplMenu(dom, d, 'ingress', 'sameNs');
  pickTpl(dom, d, 'From specific pods');
  assert.deepEqual(subheads(d), ['Pods'], 'sameNs — подзаголовок Pods');
  click(dom, d.querySelector('#modal-rule .btn-cancel'));
  // everything: только note, без редакторов и Add source
  openTplMenu(dom, d, 'ingress', 'cluster');
  pickTpl(dom, d, 'From everything in the cluster');
  assert.equal(modal(d).querySelectorAll('.peer-labels').length, 0, 'у everything нет редакторов');
  assert.equal(addPeerVisible(d), false);
  click(dom, d.querySelector('#modal-rule .btn-apply'));
  assert.deepEqual(plain(NPE.getState().spec.ingress[0].from[0]), { namespaceSelector: {}, podSelector: {} });
  dom.window.close();
});
test('редактирование чипа: шаблон выводится из peer (RICH)', () => {
  const { dom, d, NPE } = setup();
  seedRich({ d, NPE });
  // egress cluster kube-dns → k8sDns: note + редактируемые редакторы
  click(dom, d.querySelector('.slice-card[data-dir="egress"][data-zone="cluster"] .chip-edit'));
  let m = modal(d);
  assert.equal(m.querySelector('.peer-type'), null, 'выбора варианта нет');
  const note = m.querySelector('.peer-tpl-note');
  assert.ok(note && note.textContent.includes('Kubernetes DNS'), 'kube-dns-форма распознана');
  const podKey = [...m.querySelectorAll('.peer-labels .label-key')].find(i => i.value === 'k8s-app');
  assert.ok(podKey, 'редакторы редактируемы');
  setVal(dom, podKey.closest('.label-row').querySelector('.label-val'), 'core-dns');
  click(dom, m.querySelector('.btn-apply'));
  assert.equal(NPE.getState().spec.egress[0].to[0].podSelector.matchLabels['k8s-app'], 'core-dns');
  const signs2 = [...d.querySelector('.slice-card[data-dir="egress"][data-zone="cluster"] .chip').querySelectorAll('.chip-sign')].map(e => e.textContent);
  assert.deepEqual(signs2, ['namespace:kube-system', 'pod:k8s-app=core-dns']);
  // ingress sameNs role=frontend → specificPods: pod-редактор есть
  click(dom, d.querySelector('.slice-card[data-dir="ingress"][data-zone="sameNs"] .chip-edit'));
  m = modal(d);
  assert.ok(m.querySelector('.peer-labels'), 'редактор specific pods');
  assert.deepEqual(subheads(d), ['Pods'], 'sameNs — подзаголовок Pods');
  // ingress outside 203.0.113.0/24 → cidr
  click(dom, d.querySelector('.slice-card[data-dir="ingress"][data-zone="outside"] .chip-edit'));
  m = modal(d);
  assert.equal(m.querySelector('.peer-ipblock-cidr').value, '203.0.113.0/24', 'cidr-редактор со значением');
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
  assert.equal(d.querySelector('#modal-rule .peer-type'), null, 'выбора варианта нет');
  const note2 = items[1].querySelector('.peer-tpl-note');
  assert.ok(note2 && note2.textContent === 'Any traffic', 'note у пустого peer');
  assert.ok(items[1].querySelector('.peer-del'), 'много-peer правило — ✕ остаётся');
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
  assert.ok(modal(d).classList.contains('open'));
  assert.ok(modal(d).querySelector('.modal-errors').textContent.length > 0);
  assert.equal(JSON.stringify(NPE.getState()), before, 'state не изменился после заблокированного apply');
  click(dom, d.querySelector('#modal-rule .btn-cancel'));
  assert.ok(!modal(d).classList.contains('open'));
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
  assert.ok(!modal(d).classList.contains('open'));
  dom.window.close();
});

test('esc закрывает без применения; add-peer добавляет редактируемый peer', () => {
  const { dom, d, NPE } = setup();
  seedRich({ d, NPE });
  openTplMenu(dom, d, 'egress', 'sameNs');
  pickTpl(dom, d, 'To specific pods');
  assert.equal(addPeerVisible(d), true, 'Add destination есть у редактируемого шаблона');
  click(dom, d.querySelector('#modal-rule .btn-add-peer'));
  assert.equal(d.querySelectorAll('#modal-rule .peer-item').length, 2, 'add-peer добавил peer');
  d.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.ok(!modal(d).classList.contains('open'));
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

test('порты: протокол без порта и голое число', () => {
  const { dom, d, NPE } = setup();
  openTplMenu(dom, d, 'ingress', 'outside');
  pickTpl(dom, d, 'From CIDR');
  setVal(dom, d.querySelector('#modal-rule .peer-ipblock-cidr'), '10.0.0.0/8');
  setVal(dom, portsText(d), '/udp, 9000');
  click(dom, d.querySelector('#modal-rule .btn-apply'));
  assert.deepEqual(plain(NPE.getState().spec.ingress[0].ports), [{ protocol: 'UDP' }, { port: 9000 }]);
  dom.window.close();
});
