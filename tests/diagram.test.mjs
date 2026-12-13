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
  assert.equal(d.querySelector('.slice-card[data-dir="ingress"][data-zone="outside"] h3').textContent, 'Outside cluster');
  assert.equal(d.querySelector('.slice-card[data-dir="ingress"][data-zone="sameNs"] h3').textContent, 'In Namespace');
  assert.equal(d.querySelector('.slice-card[data-dir="egress"][data-zone="cluster"] h3').textContent, 'In Cluster');
  assert.equal(d.querySelectorAll('.chip').length, 0);
  // шапка: заголовок + кнопка «+ Add rule» в каждой из 6 карточек
  assert.equal(d.querySelectorAll('.slice-card-head').length, 6);
  assert.equal(d.querySelector('.slice-card[data-dir="ingress"] .add-rule-btn').textContent, '+ Add rule');
  // дефолтные цели (порядок зон: outside, sameNs, cluster)
  assert.deepEqual([...d.querySelectorAll('.slice-card[data-dir="ingress"] .default-target')].map(e => e.textContent),
    ['Any endpoint', 'Everything in the namespace', 'Everything in the cluster']);
  assert.deepEqual([...d.querySelectorAll('.slice-card[data-dir="egress"] .default-target')].map(e => e.textContent),
    ['Any endpoint', 'Everything in the namespace', 'Rest of the traffic', 'Kubernetes DNS']);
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

test('карточка зоны: шапка (title + «+ Add rule»), чипы сверху, дефолтные цели снизу', () => {
  const { dom, d, NPE } = setup();
  seedRich({ d, NPE });
  // egress-cluster имеет чип (dns) и дефолтные цели
  const card = d.querySelector('.slice-card[data-dir="egress"][data-zone="cluster"]');
  const head = card.querySelector('.slice-card-head');
  assert.ok(head, 'есть шапка');
  assert.equal(head.querySelector('h3').textContent, 'In Cluster');
  assert.equal(head.querySelector('.add-rule-btn').textContent, '+ Add rule');
  // порядок детей карточки: шапка, чипы реальных правил, дефолтные цели
  assert.deepEqual([...card.children].map(c => c.className),
    ['slice-card-head', 'chip-list', 'default-targets'], 'чипы сверху, дефолтные цели снизу');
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

test('снятие policyTypes через замок: замок открывается, правила остаются', () => {
  const { dom, window, d, NPE } = setup();
  seedRich({ d, NPE });
  assert.ok(d.querySelector('.lock-btn[data-dir="ingress"]').classList.contains('lock-closed'), 'policyTypes содержит Ingress — замок закрыт');
  d.querySelector('.lock-btn[data-dir="ingress"]').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  assert.equal(NPE.getState().spec.ingress.length, 2);
  assert.ok(!NPE.getState().spec.policyTypes.includes('Ingress'));
  assert.ok(d.querySelector('.lock-btn[data-dir="ingress"]').classList.contains('lock-open'), 'замок ingress открыт');
  d.querySelector('.lock-btn[data-dir="ingress"]').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  assert.equal(d.querySelectorAll('.slice-card[data-dir="ingress"] .chip').length, 2);
  dom.window.close();
});

test('deny-all: замок ingress закрыт (красный), egress открыт', () => {
  const { dom, d, NPE } = setup();
  NPE.setState(NPE.normalizePolicy({ metadata: { name: 't' }, spec: { policyTypes: ['Ingress'], ingress: [] } }).policy);
  assert.ok(d.querySelector('.lock-btn[data-dir="ingress"]').classList.contains('lock-closed'), 'ingress запрещён по умолчанию');
  assert.ok(d.querySelector('.lock-btn[data-dir="egress"]').classList.contains('lock-open'), 'egress разрешён по умолчанию');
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
  dom.window.close();
});

// ===== стрелки от каждого блока-строки (чип / дефолтная цель) к pod: ортогональные, скруглённые углы ~10px =====

test('по одной стрелке на строку: чип и дефолтная цель', () => {
  const { dom, d, NPE } = setup();
  // дефолтная политика: чипов нет, только дефолтные цели (ingress 3 + egress 4)
  let rows = d.querySelectorAll('.slice-card .chip, .slice-card .default-target');
  let paths = d.querySelectorAll('#arrows > path');
  assert.equal(paths.length, rows.length, 'дефолт: по одной стрелке на строку');
  assert.ok(rows.length >= 7, `ожидалось >= 7 строк в дефолтной политике, найдено ${rows.length}`);
  // богатая политика: стрелки получают и чипы реальных правил
  seedRich({ d, NPE });
  rows = d.querySelectorAll('.slice-card .chip, .slice-card .default-target');
  paths = d.querySelectorAll('#arrows > path');
  assert.ok(d.querySelectorAll('.slice-card .chip').length >= 1, 'в богатой политике есть чипы');
  assert.equal(paths.length, rows.length, 'богатая: по одной стрелке на строку (чип + цель)');
  dom.window.close();
});

test('стрелка: ортогональный маршрут от строки к pod с двумя скруглёнными углами', () => {
  const { dom, d, NPE } = setup();
  const rect = (l, t, r, b) => ({ left: l, top: t, right: r, bottom: b, width: r - l, height: b - t, x: l, y: t });
  // pod: левая грань 500, правая 700, верх 200, низ 300 (centerY 250)
  // дефолтные цели ingress (3 строки, i=0..2): centerY 70 / 250 / 430, правая грань 290
  const cyMap = { outside: 70, sameNs: 250, cluster: 430 };
  const origGB = dom.window.Element.prototype.getBoundingClientRect;
  dom.window.Element.prototype.getBoundingClientRect = function () {
    if (this.id === 'diagram') return rect(0, 0, 1200, 500);
    if (this.id === 'pod-card') return rect(500, 200, 700, 300);
    if (this.classList && this.classList.contains('default-target')) {
      const card = this.closest('.slice-card');
      const cy = cyMap[card && card.dataset.zone] ?? 250;
      return card && card.dataset.dir === 'egress'
        ? rect(910, cy - 10, 1080, cy + 10)   // egress: левая грань 910
        : rect(120, cy - 10, 290, cy + 10);   // ingress: правая грань 290
    }
    return origGB.call(this);
  };
  try {
    NPE.render();
  } finally {
    dom.window.Element.prototype.getBoundingClientRect = origGB;
  }

  const ing = d.querySelector('#arrows > path[data-dir="ingress"][data-zone="outside"]');
  const dd = ing.getAttribute('d');
  assert.ok(!/C/.test(dd), 'нет кубических кривых — ортогональный маршрут');
  assert.equal((dd.match(/A 10 10/g) || []).length, 2, 'два скруглённых прямых угла радиусом 10');
  assert.ok(/^M 290 70/.test(dd), 'выход из правой грани строки (right=290, centerY=70) — а не из карточки');
  assert.ok(/L 500 214$/.test(dd), 'вход в pod перпендикулярно левой грани (x=500, точка входа y=214)');
  dom.window.close();
});

test('стрелка строки без вертикального смещения остаётся прямой', () => {
  const { dom, d, NPE } = setup();
  const rect = (l, t, r, b) => ({ left: l, top: t, right: r, bottom: b, width: r - l, height: b - t, x: l, y: t });
  const cyMap = { outside: 70, sameNs: 250, cluster: 430 };
  const origGB = dom.window.Element.prototype.getBoundingClientRect;
  dom.window.Element.prototype.getBoundingClientRect = function () {
    if (this.id === 'diagram') return rect(0, 0, 1200, 500);
    if (this.id === 'pod-card') return rect(500, 200, 700, 300);
    if (this.classList && this.classList.contains('default-target')) {
      const card = this.closest('.slice-card');
      const cy = cyMap[card && card.dataset.zone] ?? 250;
      return card && card.dataset.dir === 'egress'
        ? rect(910, cy - 10, 1080, cy + 10)
        : rect(120, cy - 10, 290, cy + 10);
    }
    return origGB.call(this);
  };
  try {
    NPE.render();
  } finally {
    dom.window.Element.prototype.getBoundingClientRect = origGB;
  }
  // sameNs — вторая строка (i=1): точка входа ay = 200+14+1*(100-28)/2 = 250 == centerY строки → dy=0
  const ing = d.querySelector('#arrows > path[data-dir="ingress"][data-zone="sameNs"]');
  const dd = ing.getAttribute('d');
  assert.equal(dd, 'M 290 250 L 500 250', 'dy=0 → прямая горизонталь без дуг');
  dom.window.close();
});