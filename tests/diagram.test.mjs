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
  const signsOf = sel => [...d.querySelector(sel).querySelectorAll('.chip-sign')].map(e => e.textContent);
  assert.deepEqual(signsOf('.slice-card[data-dir="ingress"][data-zone="sameNs"] .chip'), ['pod:role=frontend']);
  assert.deepEqual(signsOf('.slice-card[data-dir="egress"][data-zone="cluster"] .chip'), ['namespace:kube-system', 'pod:k8s-app=kube-dns']);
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

test('маркеры стрелок: разрешение — зелёный, запрет — красный (цвет из CSS-переменных темы)', () => {
  const { dom, d } = setup();
  const ok = d.querySelector('#arrows marker#arrow-head path');
  const deny = d.querySelector('#arrows marker#arrow-head-deny path');
  assert.ok(ok && deny, 'оба маркера существуют');
  assert.equal(ok.getAttribute('fill'), null, 'fill не захардкожен в атрибуте — цвет приходит из CSS');
  assert.ok(ok.classList.contains('arrow-head-ok'), 'класс ok-маркера');
  assert.ok(deny.classList.contains('arrow-head-deny'), 'класс deny-маркера');
  const css = d.querySelector('style').textContent;
  assert.match(css, /#arrows \.arrow-head-ok\s*\{\s*fill:\s*var\(--ok\)/, 'наконечник ok — цвет --ok темы');
  assert.match(css, /#arrows \.arrow-head-deny\s*\{\s*fill:\s*var\(--err\)/, 'наконечник deny — цвет --err темы');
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

test('удаление последнего peer-item удаляет правило целиком: в YAML не остаётся осиротевших ports', () => {
  const { dom, window, d, NPE } = setup();
  seedRich({ d, NPE });
  const chip = d.querySelector('.slice-card[data-dir="ingress"][data-zone="sameNs"] .chip');
  chip.querySelector('.chip-remove').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  const ingress = NPE.getState().spec.ingress;
  assert.equal(ingress.length, 1, 'правило с единственным peer-item удалено целиком');
  assert.ok(ingress[0].from[0].ipBlock, 'другое правило (ipBlock) не задето');
  assert.ok(!/8080/.test(d.querySelector('#yaml-text').value),
    'порт удалённого правила не остался в YAML как осиротевший ports');
  dom.window.close();
});

test('удаление одного peer-item из правила с несколькими peer\'ами сохраняет правило и его порты', () => {
  const { dom, window, d, NPE } = setup();
  NPE.setState(NPE.normalizePolicy({
    metadata: { name: 'multi-peer' },
    spec: {
      policyTypes: ['Ingress'],
      ingress: [{
        from: [
          { podSelector: { matchLabels: { role: 'frontend' } } },
          { ipBlock: { cidr: '203.0.113.0/24' } },
        ],
        ports: [{ protocol: 'TCP', port: 8080 }],
      }],
    },
  }).policy);
  assert.equal(d.querySelectorAll('.slice-card[data-dir="ingress"] .chip').length, 2);
  const chip = d.querySelector('.slice-card[data-dir="ingress"][data-zone="sameNs"] .chip');
  chip.querySelector('.chip-remove').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  const rules = NPE.getState().spec.ingress;
  assert.equal(rules.length, 1, 'правило осталось — у него ещё есть peer-item');
  assert.equal(rules[0].from.length, 1);
  assert.ok(rules[0].from[0].ipBlock, 'остался ipBlock peer');
  assert.deepEqual(plain(rules[0].ports), [{ port: 8080, protocol: 'TCP' }],
    'порты правила сохранены (ports — уровень правила, а не peer-item)');
  dom.window.close();
});

// ===== вариант А: ingress сходится в одну общую точку у pod и одна стрелка ведёт в замок;
// egress разится от замка стволом до уровня строки и входит в строку по прямой =====

// стаб геометрии: diagram 1200x500; pod: левая грань 500, правая 700, centerY 250;
// замки с центром на границе pod (ingress 485..515, egress 685..715, centerY 250);
// строки (дефолтные цели): ingress правая грань 290, egress левая грань 910;
// centerY строк по зонам: outside 70 / sameNs 250 / cluster 430
function stubGeometry(win) {
  const rect = (l, t, r, b) => ({ left: l, top: t, right: r, bottom: b, width: r - l, height: b - t, x: l, y: t });
  const cyMap = { outside: 70, sameNs: 250, cluster: 430 };
  const origGB = win.Element.prototype.getBoundingClientRect;
  win.Element.prototype.getBoundingClientRect = function () {
    if (this.id === 'diagram') return rect(0, 0, 1200, 500);
    if (this.id === 'pod-card') return rect(500, 200, 700, 300);
    if (this.classList && this.classList.contains('lock-btn')) {
      return this.dataset.dir === 'ingress' ? rect(485, 235, 515, 265) : rect(685, 235, 715, 265);
    }
    if (this.classList && (this.classList.contains('chip') || this.classList.contains('default-target'))) {
      const card = this.closest('.slice-card');
      const cy = cyMap[card && card.dataset.zone] ?? 250;
      return card && card.dataset.dir === 'egress'
        ? rect(910, cy - 10, 1080, cy + 10)   // egress: левая грань 910
        : rect(120, cy - 10, 290, cy + 10);   // ingress: правая грань 290
    }
    return origGB.call(this);
  };
  return () => { win.Element.prototype.getBoundingClientRect = origGB; };
}

function renderStubs(window, fn) {
  const restore = stubGeometry(window);
  try { fn(); } finally { restore(); }
}

test('по одной стрелке на строку + одна подводящая стрелка к замку (ingress)', () => {
  const { dom, d, NPE } = setup();
  // дефолтная политика: чипов нет, только дефолтные цели (ingress 3 + egress 4)
  let rows = d.querySelectorAll('.slice-card .chip, .slice-card .default-target');
  assert.equal(rows.length, 7, 'в дефолтной политике 7 строк');
  let paths = d.querySelectorAll('#arrows > path');
  assert.equal(paths.length, rows.length + 1, 'дефолт: стрелки строк + одна подводящая');
  // богатая политика: стрелки получают и чипы реальных правил
  seedRich({ d, NPE });
  rows = d.querySelectorAll('.slice-card .chip, .slice-card .default-target');
  assert.ok(rows.length >= 10, `в богатой политике >= 10 строк, найдено ${rows.length}`);
  paths = d.querySelectorAll('#arrows > path');
  assert.equal(paths.length, rows.length + 1, 'богатая: стрелки строк + одна подводящая');
  dom.window.close();
});

test('наконечники: подводящая стрелка (ingress) и стрелки egress — есть, у строк ingress нет', () => {
  const { dom, window, d, NPE } = setup();
  renderStubs(window, () => NPE.render());
  const feeds = d.querySelectorAll('#arrows > path[data-role="feed"]');
  assert.equal(feeds.length, 1, 'ровно одна подводящая стрелка');
  assert.equal(feeds[0].dataset.dir, 'ingress');
  assert.ok(feeds[0].getAttribute('marker-end'), 'подводящая стрелка имеет наконечник (в замок)');
  const ingRows = d.querySelectorAll('#arrows > path[data-dir="ingress"]:not([data-role="feed"])');
  assert.ok(ingRows.length >= 3);
  for (const p of ingRows) assert.equal(p.getAttribute('marker-end'), null, 'у строк ingress наконечников нет — это линии схода');
  const egRows = d.querySelectorAll('#arrows > path[data-dir="egress"]');
  assert.ok(egRows.length >= 4);
  for (const p of egRows) assert.ok(p.getAttribute('marker-end'), 'у строк egress наконечник (вход в строку)');
  dom.window.close();
});

test('строка ingress: отход от грани строки, один скруглённый угол на шине, сход в общую точку', () => {
  const { dom, window, d, NPE } = setup();
  renderStubs(window, () => NPE.render());
  // шина busX = lockL(485) - 20 = 465; общая точка J = (465, 250)
  const sel = z => d.querySelector(`#arrows > path[data-dir="ingress"][data-zone="${z}"]:not([data-role="feed"])`);
  const outside = sel('outside').getAttribute('d');
  assert.ok(!/C/.test(outside), 'нет кубических кривых — ортогональный маршрут');
  assert.equal(outside, 'M 290 70 L 455 70 A 10 10 0 0 1 465 80 L 465 250',
    'выход из правой грани строки → угол у шины → вертикаль к общей точке (465, 250)');
  const cluster = sel('cluster').getAttribute('d');
  assert.equal(cluster, 'M 290 430 L 455 430 A 10 10 0 0 0 465 420 L 465 250',
    'нижняя строка: угол вниз, вертикаль вверх к общей точке');
  dom.window.close();
});

test('строка на уровне замка идёт прямо; подводящая стрелка — от общей точки к замку', () => {
  const { dom, window, d, NPE } = setup();
  renderStubs(window, () => NPE.render());
  // sameNs: centerY 250 == cy замка → dy=0, без углов
  const sameNs = d.querySelector('#arrows > path[data-dir="ingress"][data-zone="sameNs"]:not([data-role="feed"])').getAttribute('d');
  assert.equal(sameNs, 'M 290 250 L 465 250', 'dy=0 → прямая до общей точки');
  // подводящая: от общей точки (465, 250) до грани замка (485 - 1)
  const feed = d.querySelector('#arrows > path[data-role="feed"]').getAttribute('d');
  assert.equal(feed, 'M 465 250 L 484 250', 'одна стрелка из общей точки в замок');
  dom.window.close();
});

test('строка egress: ствол от замка, вертикаль до уровня строки, прямой вход в строку', () => {
  const { dom, window, d, NPE } = setup();
  renderStubs(window, () => NPE.render());
  // ствол: от правой грани замка (715) до busX = 715 + 18 = 733
  const sel = z => d.querySelector(`#arrows > path[data-dir="egress"][data-zone="${z}"]`);
  const outside = sel('outside').getAttribute('d');
  assert.ok(!/C/.test(outside), 'нет кубических кривых — ортогональный маршрут');
  assert.equal(outside, 'M 715 250 L 723 250 A 10 10 0 0 0 733 240 L 733 80 A 10 10 0 0 1 743 70 L 910 70',
    'ствол из замка → два скруглённых угла → вход в левую грань строки по прямой');
  const sameNs = sel('sameNs').getAttribute('d');
  assert.equal(sameNs, 'M 715 250 L 910 250', 'строка на уровне замка — прямой вход');
  dom.window.close();
});

test('замок: центр на границе pod, обводки нет, цветная заливка и белый значок', () => {
  const { dom, d } = setup();
  const css = d.querySelector('style').textContent;
  assert.match(css, /\.lock-btn\s*\{[^}]*border:\s*none/, 'обводка убрана');
  assert.match(css, /\.lock-btn\[data-dir="ingress"\]\s*\{\s*left:\s*-16px/, 'замок ingress: центр на левой границе pod');
  assert.match(css, /\.lock-btn\[data-dir="egress"\]\s*\{\s*right:\s*-16px/, 'замок egress: центр на правой границе pod');
  assert.match(css, /\.lock-btn\.lock-open\s*\{[^}]*background:\s*var\(--ok\)/, 'открыт — зелёная заливка (цвет темы)');
  assert.match(css, /\.lock-btn\.lock-closed\s*\{[^}]*background:\s*var\(--err\)/, 'закрыт — красная заливка (цвет темы)');
  assert.match(css, /\.lock-btn\.lock-open\s*\{[^}]*color:\s*#fff/, 'значок открытого замка белый');
  assert.match(css, /\.lock-btn\.lock-closed\s*\{[^}]*color:\s*#fff/, 'значок закрытого замка белый');
  dom.window.close();
});
// ===== целевой блок: формат «ключ: значение» + блоки-лейблы podSelector =====

test('целевой блок: apiVersion сверху серым, строка «namespace / name» с карандашом', () => {
  const { dom, d, NPE } = setup();
  const meta = d.querySelector('.pod-meta');
  assert.ok(meta, 'контейнер .pod-meta существует');
  const rows = [...meta.querySelectorAll('.pod-meta-row')];
  assert.equal(rows.length, 2, 'две строки: apiVersion и namespace/name');
  // первая строка — apiVersion: серая, только значение, без ключа
  assert.ok(rows[0].classList.contains('pod-apirow'), 'первая строка — серая apiVersion');
  assert.equal(d.querySelector('#pod-apiversion').textContent, 'networking.k8s.io/v1');
  const css = d.querySelector('style').textContent;
  assert.match(css, /\.pod-apirow\s*\{[^}]*color:\s*var\(--text-3\)/, 'строка apiVersion приглушённая (--text-3)');
  // вторая строка: значения через слэш
  const nameRow = rows[1];
  assert.equal(nameRow.textContent.replace(/\s+/g, ' ').trim(), 'your-namespace / untitled-policy');
  assert.equal(d.querySelector('#pod-ns').textContent, 'your-namespace');
  assert.equal(d.querySelector('#pod-name').textContent, 'untitled-policy');
  // кнопка Edit — в первой строке (на уровне apiVersion): карандаш + явный текст «Edit»
  const edit = d.querySelector('#pod-edit');
  assert.ok(edit, 'кнопка Edit существует');
  assert.equal(edit.getAttribute('aria-label'), 'Edit');
  assert.ok(rows[0].contains(edit), 'кнопка Edit — в строке apiVersion');
  assert.match(edit.textContent.trim(), /^Edit$/, 'явный текст «Edit» рядом с карандашом');
  assert.ok(!nameRow.contains(edit), 'на строке namespace/name кнопки Edit нет');
  // ключей «name:/namespace:/apiVersion:» больше нигде нет
  assert.doesNotMatch(meta.textContent, /name:|namespace:|apiVersion:/, 'ключи убраны');
  // без namespace показывается только имя
  NPE.setState(NPE.normalizePolicy({ metadata: { name: 'solo' }, spec: {} }).policy);
  const nameRow2 = d.querySelector('#pod-name').closest('.pod-meta-row');
  assert.equal(nameRow2.textContent.trim(), 'solo', 'без namespace — только имя');
  assert.equal(d.querySelector('#pod-selector-summary'), null, 'старая кнопка-саммари убрана');
  dom.window.close();
});

test('целевой блок той же ширины, что карточки зон (380px, border-box)', () => {
  const { dom, d } = setup();
  const css = d.querySelector('style').textContent;
  const slice = css.match(/\.slice-card\s*\{[^}]*\}/)[0];
  const pod = css.match(/#pod-card\s*\{[^}]*\}/)[0];
  assert.match(slice, /max-width:\s*380px/, 'карточка зоны — максимум 380px');
  assert.match(pod, /width:\s*380px/, 'целевой блок — 380px');
  assert.match(pod, /box-sizing:\s*border-box/, 'у целевого блока border-box (-padding не расширяет ширину)');
  assert.doesNotMatch(pod, /min-width:\s*220px/, 'старый min-width: 220px убран');
  dom.window.close();
});

test('замки на одном уровне с разделителем podSelector', () => {
  const { dom, d } = setup();
  const divRow = d.querySelector('#pod-selector-divider').closest('.pod-divider-row');
  assert.ok(divRow, 'разделитель обёрнут в .pod-divider-row');
  assert.equal(divRow.querySelectorAll('.lock-btn').length, 2, 'оба замка внутри строки разделителя');
  const css = d.querySelector('style').textContent;
  assert.match(css, /\.pod-divider-row\s*\{[^}]*position:\s*relative/, 'строка разделителя — контейнер позиционирования замков');
  dom.window.close();
});

test('pod selector: разделитель «Pod selector» и пиллы как в чипах правил', () => {
  const { dom, d, NPE } = setup();
  const div = d.querySelector('#pod-selector-divider');
  assert.ok(div, 'разделитель существует');
  assert.equal(div.textContent, 'Pod selector');
  // дефолт: podSelector {} → пилл «pod:any» (как пустой podSelector в чипах)
  assert.deepEqual([...d.querySelectorAll('#pod-labels .chip-sign')].map(e => e.textContent), ['pod:any']);
  // богатая политика: pod:app=web
  seedRich({ d, NPE });
  assert.deepEqual([...d.querySelectorAll('#pod-labels .chip-sign')].map(e => e.textContent), ['pod:app=web']);
  // matchExpressions → пилл на каждое выражение (формат как в чипах: in [...]/exists)
  NPE.setState(NPE.normalizePolicy({ metadata: { name: 't' }, spec: { podSelector: { matchExpressions: [
    { key: 'tier', operator: 'In', values: ['web', 'api'] },
    { key: 'debug', operator: 'Exists' },
  ] } } }).policy);
  assert.deepEqual([...d.querySelectorAll('#pod-labels .chip-sign')].map(e => e.textContent),
    ['pod:tier in [web,api]', 'pod:debug exists']);
  // пиллы остались inline (горизонтальная переносимая строка), выровнены по левому краю
  const css = d.querySelector('style').textContent;
  const labelsCss = css.match(/\.pod-labels\s*\{[^}]*\}/)[0];
  assert.match(labelsCss, /flex-wrap:\s*wrap/, 'пиллы inline — строка с переносом');
  assert.doesNotMatch(labelsCss, /flex-direction:\s*column/, 'без вертикальной раскладки');
  assert.match(labelsCss, /justify-content:\s*flex-start/, 'выравнивание по левому краю');
  // смешанный случай: matchLabels + matchExpressions — каждый в своём пилле
  NPE.setState(NPE.normalizePolicy({ metadata: { name: 't' }, spec: { podSelector: { matchLabels: { app: 'web', tier: 'frontend' }, matchExpressions: [{ key: 'env', operator: 'In', values: ['prod'] }] } } }).policy);
  assert.deepEqual([...d.querySelectorAll('#pod-labels .chip-sign')].map(e => e.textContent),
    ['pod:app=web', 'pod:tier=frontend', 'pod:env in [prod]']);
  dom.window.close();
});

// ===== чипы: размер текста, серый фон, пилл портов; стрелки дефолтных целей при запрете =====

test('чипы: текст одного размера с дефолтными таргетами, серый фон, своя обводка', () => {
  const { dom, d } = setup();
  const css = d.querySelector('style').textContent;
  const chip = css.match(/\.chip\s*\{[^}]*\}/)[0];
  const def = css.match(/\.default-target\s*\{[^}]*\}/)[0];
  const fsChip = chip.match(/font-size:\s*(\d+)px/);
  const fsDef = def.match(/font-size:\s*(\d+)px/);
  assert.ok(fsChip, 'у чипа задан font-size');
  assert.ok(fsDef, 'у дефолтного таргета задан font-size');
  assert.equal(fsChip[1], fsDef[1], 'размер текста одинаковый');
  assert.match(chip, /background:\s*var\(--inset\)/, 'фон чипа — серый, как у дефолтных таргетов');
  assert.match(def, /background:\s*var\(--inset\)/);
  const bdChip = chip.match(/border:\s*([^;}]+)/)[1].trim();
  const bdDef = def.match(/border:\s*([^;}]+)/)[1].trim();
  assert.notEqual(bdChip, bdDef, 'обводка чипа отличается от обводки дефолтных таргетов');
  assert.match(bdChip, /var\(--ok\)/, 'обводка чипа зелёная (--ok темы) — чипы разрешающие');
  dom.window.close();
});

test('пиллы: единый шрифт 13px и в чипах правил, и в блоке целевого pod-а', () => {
  const { dom, d } = setup();
  const css = d.querySelector('style').textContent;
  const sign = css.match(/\.chip-sign,\s*\.chip-ports\s*\{[^}]*\}/)[0];
  assert.ok(sign, 'правило .chip-sign, .chip-ports существует');
  const fs = sign.match(/font-size:\s*(\d+)px/);
  assert.ok(fs, 'у пиллов задан явный font-size (иначе в pod-блоке наследуется дефолтный)');
  const chip = css.match(/\.chip\s*\{[^}]*\}/)[0];
  assert.equal(fs[1], chip.match(/font-size:\s*(\d+)px/)[1], 'размер пилл = размер текста чипа');
  dom.window.close();
});

test('чипы правил: селектор и порты отдельными лейблами', () => {
  const { dom, d, NPE } = setup();
  seedRich({ d, NPE });
  const pill = sel => {
    const el = d.querySelector(sel + ' .chip-ports');
    return el ? el.textContent : null;
  };
  assert.equal(pill('.slice-card[data-dir="ingress"][data-zone="sameNs"]'), '8080/tcp', 'порты — отдельный лейбл');
  assert.equal(pill('.slice-card[data-dir="ingress"][data-zone="outside"]'), '443/tcp');
  assert.equal(pill('.slice-card[data-dir="egress"][data-zone="cluster"]'), '53/udp');
  // селектор — пилл-признак с префиксом pod:
  assert.equal(d.querySelector('.slice-card[data-dir="ingress"][data-zone="sameNs"] .chip-sign').textContent, 'pod:role=frontend');
  // у дефолтных таргетов пиллов нет
  assert.equal(d.querySelector('.default-target .chip-ports'), null);
  // правило без портов — пилл «0/any» (все порты, любой протокол)
  NPE.setState(NPE.normalizePolicy({ metadata: { name: 't' }, spec: { policyTypes: ['Ingress'], ingress: [{ from: [{ podSelector: {} }] }] } }).policy);
  assert.equal(pill('.slice-card[data-dir="ingress"][data-zone="sameNs"]'), '0/any', 'без портов — пилл 0/any');
  dom.window.close();
});

test('замок закрыт: стрелки дефолтных целей — deny, чипы правил — ok', () => {
  const { dom, d, NPE } = setup();
  // замки открыты (unrestricted): все строки ok
  const rowsAll = () => [...d.querySelectorAll('#arrows > path[data-kind]')];
  assert.ok(rowsAll().length > 0, 'строки различимы по data-kind');
  for (const p of rowsAll()) assert.ok(p.classList.contains('arrow-ok'), `unrestricted: ${p.dataset.kind} ok`);
  seedRich({ d, NPE });
  // restricted: дефолтные цели deny, чипы ok
  const defIn = [...d.querySelectorAll('#arrows > path[data-dir="ingress"][data-kind="default"]')];
  assert.ok(defIn.length >= 3);
  for (const p of defIn) assert.ok(p.classList.contains('arrow-deny'), 'ingress: дефолтные цели deny');
  const chipIn = [...d.querySelectorAll('#arrows > path[data-dir="ingress"][data-kind="chip"]')];
  assert.ok(chipIn.length >= 2);
  for (const p of chipIn) assert.ok(p.classList.contains('arrow-ok'), 'ingress: чипы правил ok');
  const defEg = [...d.querySelectorAll('#arrows > path[data-dir="egress"][data-kind="default"]')];
  assert.ok(defEg.length >= 4);
  for (const p of defEg) {
    assert.ok(p.classList.contains('arrow-deny'), 'egress: дефолтные цели deny');
    assert.equal(p.getAttribute('marker-end'), 'url(#arrow-head-deny)', 'egress deny — красный наконечник');
  }
  const chipEg = [...d.querySelectorAll('#arrows > path[data-dir="egress"][data-kind="chip"]')];
  assert.ok(chipEg.length >= 1);
  for (const p of chipEg) assert.ok(p.classList.contains('arrow-ok'));
  // подводящая стрелка ingress остаётся на уровне направления (есть чипы — ok)
  const feed = d.querySelector('#arrows > path[data-role="feed"]');
  assert.ok(feed.classList.contains('arrow-ok'));
  dom.window.close();
});

test('deny-all: все строки ingress — deny; egress без ограничений — ok', () => {
  const { dom, d, NPE } = setup();
  NPE.setState(NPE.normalizePolicy({ metadata: { name: 't' }, spec: { policyTypes: ['Ingress'], ingress: [] } }).policy);
  const ingRows = [...d.querySelectorAll('#arrows > path[data-dir="ingress"][data-kind]')];
  assert.ok(ingRows.length >= 3);
  for (const p of ingRows) assert.ok(p.classList.contains('arrow-deny'), 'deny-all: строки deny');
  const feed = d.querySelector('#arrows > path[data-role="feed"]');
  assert.ok(feed.classList.contains('arrow-deny'), 'подводящая стрелка deny');
  const egRows = [...d.querySelectorAll('#arrows > path[data-dir="egress"][data-kind]')];
  assert.ok(egRows.length >= 4);
  for (const p of egRows) assert.ok(p.classList.contains('arrow-ok'), 'egress unrestricted — ok');
  dom.window.close();
});

// ===== дефолтные цели скрываются правилом, которое полностью их покрывает =====

function seedSpec({ NPE }, spec) {
  NPE.setState(NPE.normalizePolicy({ metadata: { name: 't' }, spec }).policy);
}

test('правило без портов скрывает цель «Any endpoint» и её стрелку; с портами — нет', () => {
  const { dom, d, NPE } = setup();
  const card = () => d.querySelector('.slice-card[data-dir="ingress"][data-zone="outside"]');
  const arrows = () => d.querySelectorAll('#arrows > path[data-dir="ingress"][data-kind="default"][data-zone="outside"]');
  // по умолчанию цель и её стрелка существуют
  assert.equal(card().querySelectorAll('.default-target').length, 1);
  assert.equal(arrows().length, 1);
  // правило без портов (форма anyEndpoint) скрывает цель вместе со стрелкой
  seedSpec({ NPE }, { policyTypes: ['Ingress'], ingress: [{ from: [{ ipBlock: { cidr: '0.0.0.0/0' } }] }] });
  assert.equal(card().querySelectorAll('.chip').length, 1);
  assert.equal(card().querySelectorAll('.default-target').length, 0, 'цель скрыта');
  assert.equal(arrows().length, 0, 'стрелка цели скрыта вместе с ней');
  // то же правило С портами не скрывает: покрывает лишь часть трафика
  seedSpec({ NPE }, { policyTypes: ['Ingress'], ingress: [{ from: [{ ipBlock: { cidr: '0.0.0.0/0' } }], ports: [{ protocol: 'TCP', port: 443 }] }] });
  assert.equal(card().querySelectorAll('.default-target').length, 1, 'с портами цель остаётся');
  assert.equal(arrows().length, 1);
  dom.window.close();
});

test('аналогично для иных групп: anyPod, everything, k8sDns, egress-цели', () => {
  const { dom, d, NPE } = setup();
  const hasTarget = (dir, zone, text) =>
    [...d.querySelectorAll(`.slice-card[data-dir="${dir}"][data-zone="${zone}"] .default-target`)]
      .some(el => el.textContent === text);
  const arrows = (dir, zone) =>
    d.querySelectorAll(`#arrows > path[data-dir="${dir}"][data-kind="default"][data-zone="${zone}"]`).length;
  // In Namespace: anyPod без портов скрывает «Everything in the namespace»
  seedSpec({ NPE }, { policyTypes: ['Ingress'], ingress: [{ from: [{ podSelector: {} }] }] });
  assert.equal(hasTarget('ingress', 'sameNs', 'Everything in the namespace'), false);
  assert.equal(arrows('ingress', 'sameNs'), 0);
  // In Cluster (ingress): everything без портов скрывает «Everything in the cluster»
  seedSpec({ NPE }, { policyTypes: ['Ingress'], ingress: [{ from: [{ namespaceSelector: {}, podSelector: {} }] }] });
  assert.equal(hasTarget('ingress', 'cluster', 'Everything in the cluster'), false);
  assert.equal(arrows('ingress', 'cluster'), 0);
  // egress In Cluster: k8sDns без портов скрывает «Kubernetes DNS», everything — «Rest of the traffic»
  const dnsPeer = { namespaceSelector: { matchLabels: { 'kubernetes.io/metadata.name': 'kube-system' } }, podSelector: { matchLabels: { 'k8s-app': 'kube-dns' } } };
  seedSpec({ NPE }, { policyTypes: ['Egress'], egress: [
    { to: [dnsPeer] },
    { to: [{ namespaceSelector: {}, podSelector: {} }] },
  ] });
  assert.equal(hasTarget('egress', 'cluster', 'Kubernetes DNS'), false);
  assert.equal(hasTarget('egress', 'cluster', 'Rest of the traffic'), false);
  assert.equal(arrows('egress', 'cluster'), 0);
  // k8sDns с DNS-портами шаблона (53 udp+tcp) скрывает «Kubernetes DNS» — цель
  // узкая и покрывается именно этим правилом; широкая «Rest of the traffic» остаётся
  seedSpec({ NPE }, { policyTypes: ['Egress'], egress: [
    { to: [dnsPeer], ports: [{ port: 53, protocol: 'UDP' }, { port: 53, protocol: 'TCP' }] },
  ] });
  assert.equal(hasTarget('egress', 'cluster', 'Kubernetes DNS'), false, 'k8sDns с DNS-портами скрывает цель');
  assert.equal(hasTarget('egress', 'cluster', 'Rest of the traffic'), true, 'широкая цель не покрыта');
  assert.equal(arrows('egress', 'cluster'), 1, 'стрелка скрыта только у DNS-цели');
  // форма kube-dns без портов — тоже скрывает (нет портов = покрываются все)
  seedSpec({ NPE }, { policyTypes: ['Egress'], egress: [{ to: [dnsPeer] }] });
  assert.equal(hasTarget('egress', 'cluster', 'Kubernetes DNS'), false, 'k8sDns без портов — цель скрыта');
  // частичное покрытие DNS (только udp) — цель остаётся: tcp-DNS по-прежнему запрещён
  seedSpec({ NPE }, { policyTypes: ['Egress'], egress: [
    { to: [dnsPeer], ports: [{ port: 53, protocol: 'UDP' }] },
  ] });
  assert.equal(hasTarget('egress', 'cluster', 'Kubernetes DNS'), true, '53/udp без tcp — цель остаётся');
  // egress Outside / In Namespace
  seedSpec({ NPE }, { policyTypes: ['Egress'], egress: [
    { to: [{ ipBlock: { cidr: '0.0.0.0/0' } }] },
    { to: [{ podSelector: {} }] },
  ] });
  assert.equal(hasTarget('egress', 'outside', 'Any endpoint'), false);
  assert.equal(hasTarget('egress', 'sameNs', 'Everything in the namespace'), false);
  assert.equal(arrows('egress', 'outside'), 0);
  assert.equal(arrows('egress', 'sameNs'), 0);
  dom.window.close();
});

test('неполное покрытие не скрывает цель: другой CIDR, specificNamespace', () => {
  const { dom, d, NPE } = setup();
  const hasTarget = (dir, zone, text) =>
    [...d.querySelectorAll(`.slice-card[data-dir="${dir}"][data-zone="${zone}"] .default-target`)]
      .some(el => el.textContent === text);
  seedSpec({ NPE }, { policyTypes: ['Ingress'], ingress: [
    { from: [{ ipBlock: { cidr: '10.0.0.0/8' } }] },
    { from: [{ namespaceSelector: { matchLabels: { 'kubernetes.io/metadata.name': 'prod' } } }] },
  ] });
  assert.equal(hasTarget('ingress', 'outside', 'Any endpoint'), true, 'другой CIDR — цель остаётся');
  assert.equal(hasTarget('ingress', 'cluster', 'Everything in the cluster'), true, 'specificNamespace — цель остаётся');
  dom.window.close();
});

// ===== ширина схемы и обрезка длинных пиллов =====

test('#diagram: max-width 1400px и центрирование (на широких мониторах блоки не разъезжаются)', () => {
  const { dom, d } = setup();
  const css = d.querySelector('style').textContent;
  const diag = css.match(/#diagram\s*\{[^}]*\}/)[0];
  assert.match(diag, /max-width:\s*1400px/, 'ограничение ширины схемы');
  assert.match(diag, /margin-left:\s*auto/, 'центрирование по горизонтали');
  assert.match(diag, /margin-right:\s*auto/, 'центрирование по горизонтали');
  dom.window.close();
});

test('пиллы: длинный текст обрезается до 50 символов многоточием, полный текст в title', () => {
  const { dom, d, NPE } = setup();
  const long = 'x'.repeat(60);
  seedSpec({ NPE }, { policyTypes: ['Ingress'], ingress: [{ from: [{ podSelector: { matchLabels: { 'some-really-long-key-name': long } } }] }] });
  const sign = d.querySelector('.slice-card[data-dir="ingress"][data-zone="sameNs"] .chip-sign');
  const full = `pod:some-really-long-key-name=${long}`;
  assert.ok(full.length > 50, 'проверка: полный текст длиннее лимита');
  assert.equal(sign.textContent.length, 50, 'видимая длина — ровно 50 символов');
  assert.ok(sign.textContent.endsWith('…'), 'видимая часть заканчивается многоточием');
  assert.equal(sign.getAttribute('title'), full, 'полный текст доступен в title');
  // много портов — пилл портов тоже обрезается
  const manyPorts = Array.from({ length: 12 }, (_, i) => ({ port: 8000 + i, protocol: 'TCP' }));
  seedSpec({ NPE }, { policyTypes: ['Ingress'], ingress: [{ from: [{ podSelector: {} }], ports: manyPorts }] });
  const portsPill = d.querySelector('.slice-card[data-dir="ingress"][data-zone="sameNs"] .chip-ports');
  assert.ok(portsPill.textContent.length <= 50, `пилл портов <= 50 символов, найдено ${portsPill.textContent.length}`);
  assert.ok(portsPill.textContent.endsWith('…'));
  assert.ok(portsPill.getAttribute('title'), 'полный список портов в title');
  // короткий текст — без обрезки и без title
  seedSpec({ NPE }, { policyTypes: ['Ingress'], ingress: [{ from: [{ podSelector: { matchLabels: { role: 'fe' } } }] }] });
  const sign2 = d.querySelector('.slice-card[data-dir="ingress"][data-zone="sameNs"] .chip-sign');
  assert.equal(sign2.textContent, 'pod:role=fe');
  assert.equal(sign2.getAttribute('title'), null, 'короткий пилл без title');
  dom.window.close();
});
