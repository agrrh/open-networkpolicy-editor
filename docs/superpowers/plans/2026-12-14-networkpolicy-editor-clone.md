# NetworkPolicy Editor Clone — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Один файл `/work/index.html` — интерактивный визуальный редактор стандартных Kubernetes NetworkPolicy со схемой «3 блока слева → pod → 3 блока справа», динамической перерисовкой и base64-синхронизацией политики в GET-параметре URL.

**Architecture:** Один HTML-файл: инлайн CSS, инлайн js-yaml 4.1.0 (MIT), инлайн JS без фреймворка. Единственный объект `state` (манифест NetworkPolicy) → синхронный `render()` перестраивает схему и чипы; модалки и шапка живут отдельно от перестроения (сохранение фокуса). Тесты: Node `node:test` + jsdom, грузящий `index.html` и вызывающий `window.NPE`.

**Tech Stack:** HTML/CSS/ vanilla JS (ES2022, без сборки); js-yaml 4.1.0 (инлайн, MIT-заголовок сохранить); тесты — Node 24 `node --test` + jsdom ^31 (devDependency).

**Spec:** `docs/superpowers/specs/2026-12-14-networkpolicy-editor-design.md`

## Global Constraints

- Deliverable — РОВНО один файл `/work/index.html`; всё инлайн (CSS, JS, js-yaml). Никаких CDN и сетевых зависимостей в рантайме.
- js-yaml 4.1.0 вшивается инлайн из `/tmp/opencode/npeditor/js-yaml.min.js` (скачан, 39 КБ), лицензионный заголовок `/*! js-yaml 4.1.0 ... @license MIT */` сохраняется.
- UI на русском. Точные строки (не перефразировать): заголовок приложения «Редактор NetworkPolicy»; колонки «Ingress» / «Egress»; зоны «Вне кластера», «В том же Namespace», «Внутри кластера»; кнопка зоны «+ Правило»; баннеры «Разрешён весь трафик», «Весь трафик запрещён», пометка «правила сохранены, но не применяются (N)»; тулбар «Пример», «YAML», «Копировать ссылку», «Сбросить»; тост «Ссылка скопирована»; баннер ошибки URL «Не удалось загрузить политику из ссылки: {error}».
- URL-параметр: `np`; значение — base64url (RFC 4648 §5, без паддинга) от UTF-8 байтов YAML; обновление через `history.replaceState` (debounce ~300 мс, обёрнут в try/catch); при чтении принимается и обычный base64 с паддингом.
- Без Cilium; одна политика за раз; desktop-first, min-width ~1100px, уже — горизонтальный скролл.
- Семантика k8s (не нарушать): policyTypes не содержит тип → направление не ограничивается (правила остаются в state/YAML); правило без `from`/`to` или с пустым массивом → «все источники»; правило без `ports` → «все порты»; `endPort` допустим только при числовом `port`; protocol ∈ {TCP, UDP, SCTP} или отсутствует; operators ∈ {In, NotIn, Exists, DoesNotExist}, values обязательны и непусты для In/NotIn и обязаны быть пусты для Exists/DoesNotExist.
- Тесты запускаются командой `npm test` (= `node --test tests/`).

## Review Focus (пять режимов, которые сильнее всего могут укусить)

1. Чужой YAML с незнакомыми полями (`metadata.labels`, annotations, доп. ключи в spec) — не должен теряться при round-trip state→YAML→state. Тест в Task 2 (normalize сохраняет неизвестные поля) и Task 3 (round-trip).
2. Кириллица/юникод в имени политики или метках — base64- round-trip через URL не должен ломаться. Тест в Task 3.
3. Мусорный/подделанный `np` в URL — приложение показывает баннер и живёт на примере, без исключений в консоль. Тест в Task 3.
4. Грань «разрешено всё»: `ingress: [{}]`, правило без `from`, удаление последнего peer-item — колонка не должна превращаться в «запрещено всё». Тесты в Task 4 (columnModel) и Task 6 (удаление последнего item).
5. Потеря фокуса: ввод в инпут имени политики не должен сбрасывать фокус при перерендере. Тест в Task 7.

Плюс guard из спеки: в jsdom все rect нулевые — расчёт стрелок не должен бросать исключений и порождать `NaN` в атрибуте `d` (тест в Task 5).

## File Structure

- `/work/index.html` — всё приложение. Внутри, по секциям (комментарии-заголовки): (1) CSS; (2) js-yaml; (3) чистая логика (модель/валидация/YAML/URL/классификация); (4) DOM-рендер схемы; (5) модалки и формы; (6) bootstrap + `window.NPE`.
- `/work/package.json` — `{"name":"np-editor","private":true,"type":"module","scripts":{"test":"node --test tests/"},"devDependencies":{"jsdom":"^31"}}`.
- `/work/tests/harness.mjs` — загрузчик `index.html` в jsdom.
- `/work/tests/*.test.mjs` — тесты по задачам.
- `/work/docs/superpowers/...` — спека и этот план (уже есть/будет).

## DOM-контракт (имена фиксированы; тесты и реализация ссылаются на них)

- `#app` — корень; `#diagram` — контейнер схемы.
- Карточки зон: `.slice-card[data-dir="ingress|egress"][data-zone="outside|sameNs|cluster"]`; внутри `.chip-list`, кнопки `.add-rule-btn[data-dir][data-zone]`.
- Чип: `.chip[data-rule-idx][data-item-idx]` (для «любого» правила item-idx="-1"), внутри `.chip-label`, `.chip-edit`, `.chip-remove`.
- Колонка: `.col-banner[data-dir]` (текст баннера), `.any-banner[data-dir]` (для peer «Любой трафик»), `.hidden-rules-note[data-dir]`.
- Центр: `#pod-card`, `#pod-name`, `#pod-ns`, `#pod-selector-summary` (кнопка), чекбоксы `#ptype-ingress`, `#ptype-egress`.
- Стрелки: `svg#arrows` с `path` (≥6 после рендера примера).
- Шапка: `#policy-name`, `#policy-namespace` (инпуты), `#btn-sample`, `#btn-yaml`, `#btn-copy`, `#btn-reset`.
- Модалки: `#modal-rule`, `#modal-selector`, `#modal-yaml` — видны по классу `.open` на самом элементе; внутри каждой — `.panel` (клик по оверлею вне `.panel` = закрыть), `.modal-title`, `.modal-errors`, `.btn-apply`, `.btn-cancel`. В `#modal-rule`: `.peer-item` (на каждый peer; внутри `select.peer-type`, `.peer-labels`, `.peer-exprs`, `.peer-ipblock` с `input.peer-ipblock-cidr` и списком `.peer-except-row`, кнопка `.peer-del` — удалить peer), `.btn-add-peer`; `.ports-section`, `.ports-all` (checkbox), `.port-row` (на каждый порт; внутри `select.port-mode`, `input.port-num`, `input.port-name`, `input.port-end`, `select.port-proto`, кнопка удаления `.port-del`), `.btn-add-port`, `.btn-del-rule`. В `#modal-selector`: `.peer-labels`, `.peer-exprs`, `.btn-apply`, `.btn-cancel`. В `#modal-yaml`: `#yaml-text` (textarea), `.btn-apply`, `.btn-cancel`, `.yaml-error`.
- Редакторы (общие билдеры, классы едины для peer-селекторов и podSelector): метки — `.label-row` с `input.label-key`, `input.label-val`, кнопка `button.label-del`; если список пуст — всегда одна пустая строка. Выражения — `.btn-add-expr` («Добавить выражение») + `.expr-row` с `input.expr-key`, `select.expr-op` (In, NotIn, Exists, DoesNotExist), `input.expr-values` (значения через запятую), кнопка `.expr-del`.
- `#toast` — тост; `#url-error` — баннер ошибки URL.

## Имена и сигнатуры `window.NPE` (фиксированы между задачами)

```js
window.NPE = {
  // модель
  createSamplePolicy(),        // → policy (объект, как в спеке, пример allow-web-and-dns)
  normalizePolicy(raw),        // raw → {ok:true, policy} | {ok:false, error:string}
  validatePolicy(policy),      // policy → string[] (пусто = валидна)
  // yaml/url
  policyToYaml(policy),        // → string
  yamlToPolicy(text),          // → {ok:true, policy} | {ok:false, error}
  toBase64Url(str),            // → string (utf-8, без паддинга)
  fromBase64Url(s),            // → string | null (принимает base64url и base64, с/без паддинга)
  buildShareUrl(baseHref, policy), // → string (заменяет np, сохраняет прочие параметры)
  readPolicyFromSearch(search),    // search → {ok:true,policy} | {ok:false,error} | {ok:false,absent:true}
  // классификация/подписи
  classifyPeer(peer),          // peer|undefined → 'any'|'sameNs'|'cluster'|'ipBlock'
  chipLabel(peer, policyNs),   // → string (форматы ниже)
  columnModel(state, dir),     // dir:'ingress'|'egress' → {mode:'unrestricted'|'restricted', chips:[{ruleIdx,itemIdx,peer,zone,label}], denyAll:boolean, hiddenRulesCount:number}
  // приложение
  getState(),                  // → живой объект state
  setState(policy),            // заменить state → render + debounce URL-sync
  render(),                    // перерисовать схему из state (модалки/шапку не трогать)
  syncUrlNow(),                // немедленный replaceState(?np=...) в try/catch
}
```

Форматы `chipLabel(peer, policyNs)` (policyNs = `state.metadata.namespace`):
- `'any'`: `Любой трафик`
- `'sameNs'`: метки `k=v` через `, `; выражения через `; ` в виде `key Op v1,v2`; если селектор пуст: `все поды namespace ${policyNs || '(без namespace)'}`
- `'cluster'`: `в NS ${имя из kubernetes.io/metadata.name}` (если такой метки нет — `в NS ${метки}`, пустой namespaceSelector `{}` → `весь кластер`); при наличии podSelector добавляется ` поды ${pod-часть как в sameNs}`
- `'ipBlock'`: `${cidr}`; при except: ` (кроме ${except.join(', ')})`

Сводка podSelector (центральная карточка и модалка): метки `k=v` через `, ` + выражения через `; `; пусто → `все поды`.

## Canonical key order (для стабильного YAML-dump)

При нормализации собирать объекты в порядке: `apiVersion, kind, metadata{name, namespace, ...остальные как в исходнике}, spec{podSelector, policyTypes, ingress, egress}`; rule: `from|to, ports`; peer: `podSelector, namespaceSelector, ipBlock`; selector: `matchLabels, matchExpressions`; port: `port, endPort, protocol`; ipBlock: `cidr, except`. js-yaml dump без `lineWidth`-ограничений по умолчанию.
---

### Task 1: Каркас и тестовая обвязка

**Files:**
- Create: `/work/package.json`
- Create: `/work/tests/harness.mjs`
- Create: `/work/tests/scaffold.test.mjs`
- Create: `/work/index.html` (скелет)

**Interfaces:**
- Consumes: —
- Produces: `tests/harness.mjs` экспортирует `loadApp({url='http://localhost/index.html', query=''} = {}) → JSDOM` (дальше `dom.window`, `dom.document`); `index.html` — скелет с инлайн js-yaml, `window.NPE = {}`, `<div id="app">`.

- [ ] **Step 1: Пакет и зависимости**

Создать `/work/package.json`:

```json
{
  "name": "np-editor",
  "private": true,
  "type": "module",
  "scripts": { "test": "node --test tests/" },
  "devDependencies": { "jsdom": "^31" }
}
```

Выполнить `npm install` в `/work`. Убедиться, что `node --test tests/` запускается (пока 0 тестов — не ошибка).

- [ ] **Step 2: Harness**

Создать `/work/tests/harness.mjs`:

```js
import { JSDOM } from 'jsdom';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

export function loadApp({ url = 'http://localhost/index.html', query = '' } = {}) {
  return new JSDOM(html, {
    url: url + query,
    runScripts: 'dangerously',
    pretendToBeVisual: true,
  });
}
```

- [ ] **Step 3: Падающий тест каркаса**

Создать `/work/tests/scaffold.test.mjs`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from './harness.mjs';

test('страница загружается, js-yaml и NPE на месте', () => {
  const dom = loadApp();
  const { window } = dom;
  assert.ok(window.jsyaml, 'js-yaml инлайн отсутствует');
  assert.equal(typeof window.NPE, 'object');
  assert.ok(window.document.querySelector('#app'));
  dom.window.close();
});
```

- [ ] **Step 4: Убедиться, что тест падает**

Run: `npm test` в `/work`. Expected: FAIL (index.html нет / NPE не определён).

- [ ] **Step 5: Создать скелет index.html**

`/work/index.html`: doctype, `<html lang="ru">`, `<meta charset="utf-8">`, `<title>Редактор NetworkPolicy</title>`, минимальный CSS-placeholder (в `<style>`), `<div id="app"></div>`, затем два инлайн-скрипта: первый — содержимое `/tmp/opencode/npeditor/js-yaml.min.js` ЦЕЛИКОМ (одна строка, лицензионный заголовок `/*! js-yaml 4.1.0 ... @license MIT */` сохранить), второй — `'use strict'; window.NPE = {};`. Копирование js-yaml выполнить командой (например, `python3`/`cat`-склейкой), не ручным перепечатыванием.

- [ ] **Step 6: Убедиться, что тест проходит**

Run: `npm test`. Expected: PASS (1 тест).

- [ ] **Step 7: Commit**

```bash
git add package.json package-lock.json tests/ index.html
git commit -m "feat: scaffold index.html with inlined js-yaml and jsdom test harness"
```

---

### Task 2: Модель политики — пример, нормализация, валидация

**Files:**
- Modify: `/work/index.html` (секция «чистая логика» внутри второго скрипта; `window.NPE` дополняется)
- Create: `/work/tests/model.test.mjs`

**Interfaces:**
- Consumes: `loadApp` из harness; `window.NPE` (объект из Task 1).
- Produces: `NPE.createSamplePolicy() → policy`; `NPE.normalizePolicy(raw) → {ok:true, policy} | {ok:false, error}`; `NPE.validatePolicy(policy) → string[]`. Policy — объект из спеки (см. также раздел «Canonical key order»).

Правила `normalizePolicy` (реализовать ровно эти):
- raw — не plain-объект → `{ok:false, error:'policy must be a mapping'}`.
- `kind` отсутствует → `'NetworkPolicy'`; присутствует и ≠ `'NetworkPolicy'` → ошибка ``unsupported kind: ${kind}``.
- `apiVersion` отсутствует → `'networking.k8s.io/v1'`; присутствует и ≠ него → ошибка ``unsupported apiVersion: ${apiVersion}``.
- `metadata` (если есть) — объект; `name`, `namespace` — строки (缺 → `''`); прочие ключи metadata сохранять.
- `spec` (если есть) — объект, иначе ошибка.
- `spec.podSelector` (если есть) — объект; `matchLabels` — объект, `matchExpressions` — массив; неизвестные ключи селектора сохранять.
- `spec.policyTypes` — массив; оставить только `'Ingress'`/`'Egress'` без дублей; не-массив → ошибка.
- `spec.ingress`/`spec.egress` (если есть) — массив; каждый элемент — объект; `from`/`to` (если есть) — массив объектов-peer'ов; неизвестные ключи правила и peer'а сохранять.
- peer: `podSelector`/`namespaceSelector` — те же правила, что podSelector; `ipBlock` — объект с обязательной строкой `cidr` (нет → ошибка `ipBlock.cidr is required`) и опциональным массивом строк `except`.
- `ports` (если есть) — массив объектов: `port` — число или непустая строка, `endPort` — число, `protocol` — `'TCP'|'UDP'|'SCTP'`; иначе ошибка с путевым префиксом (например `ingress[0].ports[1].protocol`).
- Пустые известные контейнеры вырезать из результата: `matchLabels:{}`, `matchExpressions:[]`, `except:[]`, `ports:[]` (round-trip без мусора). Неизвестные поля НЕ трогать.

Правила `validatePolicy` (значения, не формы; строки ошибок с путём):
- `port`: число — целое 1..65535; строка — непустая. `endPort`: целое в `port..65535`; если `port` строка и есть `endPort` → ошибка `endPort requires numeric port`.
- `protocol` ∈ {TCP, UDP, SCTP}.
- matchExpressions: `operator` ∈ {In, NotIn, Exists, DoesNotExist}; In/NotIn → `values` непустой массив строк; Exists/DoesNotExist → `values` отсутствует или пуст.
- cidr: непустая строка с `/`; IPv4 — октеты 0..255, префикс 0..32; IPv6 — мягкая проверка допустимых символов (не переусложнять).
- На валидной политике возвращать `[]`.

`createSamplePolicy()` — политика из спеки (секция «URL-синхронизация», YAML-пример allow-web-and-dns), прогнанная через normalize.

- [ ] **Step 1: Падающие тесты модели**

Создать `/work/tests/model.test.mjs` (ключевые ассерты; harness — как в scaffold-тесте, `const dom = loadApp(); const NPE = dom.window.NPE;` в каждом тесте):

```js
test('пример соответствует спеке', () => {
  const p = NPE.createSamplePolicy();
  assert.equal(p.apiVersion, 'networking.k8s.io/v1');
  assert.equal(p.kind, 'NetworkPolicy');
  assert.equal(p.metadata.name, 'allow-web-and-dns');
  assert.equal(p.metadata.namespace, 'default');
  assert.equal(p.spec.podSelector.matchLabels.app, 'web');
  assert.deepEqual(p.spec.policyTypes, ['Ingress', 'Egress']);
  assert.equal(p.spec.ingress.length, 2);
  assert.equal(p.spec.egress.length, 1);
  assert.deepEqual(p.spec.egress[0].ports, [{ protocol: 'UDP', port: 53 }]);
});

test('normalize заполняет дефолты и режет пустые контейнеры', () => {
  const r = NPE.normalizePolicy({ spec: { podSelector: { matchLabels: {} } } });
  assert.equal(r.ok, true);
  assert.equal(r.policy.apiVersion, 'networking.k8s.io/v1');
  assert.equal(r.policy.kind, 'NetworkPolicy');
  assert.equal(r.policy.metadata.name, '');
  assert.deepEqual(Object.keys(r.policy.spec.podSelector), []);
});

test('normalize сохраняет неизвестные поля', () => {
  const raw = { metadata: { name: 'x', labels: { team: 'web' } }, spec: { foo: 1, ingress: [ { bar: true, from: [] } ] } };
  const p = NPE.normalizePolicy(raw).policy;
  assert.equal(p.metadata.labels.team, 'web');
  assert.equal(p.spec.foo, 1);
  assert.equal(p.spec.ingress[0].bar, true);
});

test('normalize отвергает чужие kind/apiVersion и битые формы', () => {
  assert.equal(NPE.normalizePolicy({ kind: 'CiliumNetworkPolicy' }).ok, false);
  assert.equal(NPE.normalizePolicy({ apiVersion: 'v2' }).ok, false);
  assert.equal(NPE.normalizePolicy({ spec: { ingress: 'x' } }).ok, false);
  assert.equal(NPE.normalizePolicy({ spec: { ingress: [{ from: [{ ipBlock: {} }] }] } }).ok, false);
});

test('validate ловит семантику', () => {
  const base = NPE.createSamplePolicy();
  assert.deepEqual(NPE.validatePolicy(base), []);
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
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `npm test`. Expected: FAIL (`createSamplePolicy is not a function` и т.п.).

- [ ] **Step 3: Реализовать модель в index.html**

Во втором скрипте: константа `SAMPLE_YAML` (текст примера из спеки), функции `createSamplePolicy`, `normalizePolicy`, `validatePolicy` по правилам выше; экспорт в `window.NPE`. Хелперы: `isPlainObject`, `fail(msg)` для накопления ошибок валидатора с путями.

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `npm test`. Expected: PASS (все тесты, включая scaffold).

- [ ] **Step 5: Commit**

```bash
git add index.html tests/model.test.mjs
git commit -m "feat: policy model — sample, normalize, validate"
```

---

### Task 3: YAML-кодек, base64url, URL-синхронизация, bootstrap

**Files:**
- Modify: `/work/index.html` (секции «чистая логика» и «bootstrap»)
- Create: `/work/tests/yaml-url.test.mjs`

**Interfaces:**
- Consumes: `NPE.normalizePolicy`, `NPE.createSamplePolicy` (Task 2); `loadApp({query})`.
- Produces: `NPE.policyToYaml(policy) → string`; `NPE.yamlToPolicy(text) → {ok:true,policy}|{ok:false,error}`; `NPE.toBase64Url(str) → string`; `NPE.fromBase64Url(s) → string|null`; `NPE.buildShareUrl(baseHref, policy) → string`; `NPE.readPolicyFromSearch(search) → {ok:true,policy}|{ok:false,error}|{ok:false,absent:true}`; `NPE.getState()`, `NPE.setState(policy)`, `NPE.render()` (в этом задаче — заглушка, реализация в Task 5), `NPE.syncUrlNow()`; bootstrap при загрузке страницы.

Реализация (ровно это):
- `policyToYaml`: `jsyaml.dump(policy)` (порядок ключей уже канонический из Task 2).
- `yamlToPolicy`: `jsyaml.load(text)` в try/catch (исключение → `{ok:false, error: e.message}`); результат не-объект → `{ok:false, error:'expected a YAML mapping'}`; иначе `normalizePolicy`.
- `toBase64Url(str)`: `TextEncoder` → байты → бинарная строка (`String.fromCharCode` чанками по 0x8000) → `btoa` → заменить `+`→`-`, `/`→`_`, срезать `=`.
- `fromBase64Url(s)`: `s.replace(/-/g,'+').replace(/_/g,'/')`, добить `=` до кратности 4, `atob` в try/catch (ошибка → `null`), байты → `TextDecoder('utf-8')`.
- `buildShareUrl(baseHref, policy)`: `new URL(baseHref, location.href)`; `searchParams.set('np', toBase64Url(policyToYaml(policy)))`; вернуть `u.toString()` (прочие параметры сохраняются автоматически).
- `readPolicyFromSearch(search)`: нет `np` → `{ok:false, absent:true}`; `fromBase64Url` → null → `{ok:false, error:'invalid base64'}`; иначе `yamlToPolicy`.
- Bootstrap (в конце скрипта): `const r = NPE.readPolicyFromSearch(location.search)`; ok → `setState(r.policy)`; absent → `setState(createSamplePolicy())`; ошибка → показать `#url-error` (создать элемент в шаблоне до `#app` или внутри `#app` — на усмотрение; текст `Не удалось загрузить политику из ссылки: ${r.error}`) и `setState(createSamplePolicy())`.
- `setState(policy)`: `state = normalizePolicy(policy).policy` (при ok:false — баннер и sample); `render()`; debounced URL-sync (setTimeout ~300 мс, отменять предыдущий) → `syncUrlNow()`.
- `syncUrlNow()`: `try { history.replaceState(null, '', buildShareUrl(location.href, state)); } catch (e) { /* file:// и пр. — молча */ }`.
- `render()` в этой задаче: `function render() {}` (тело появится в Task 5). `getState()` возвращает `state`.

- [ ] **Step 1: Падающие тесты YAML/URL**

Создать `/work/tests/yaml-url.test.mjs`. Ключевые ассерты:

```js
test('yaml round-trip сохраняет политику и неизвестные поля', () => {
  const p = NPE.createSamplePolicy();
  p.metadata.labels = { team: 'web' };
  const y = NPE.policyToYaml(p);
  assert.match(y, /name: allow-web-and-dns/);
  assert.match(y, /k8s-app: kube-dns/);
  const back = NPE.yamlToPolicy(y);
  assert.equal(back.ok, true);
  assert.deepStrictEqual(back.policy, p);
});

test('yamlToPolicy на мусоре', () => {
  assert.equal(NPE.yamlToPolicy('').ok, false);
  assert.equal(NPE.yamlToPolicy('[]').ok, false);
  assert.equal(NPE.yamlToPolicy('{{[').ok, false);
});

test('base64url юникод-стойкий', () => {
  const s = 'имя: веб-приложение ✓';
  assert.equal(NPE.fromBase64Url(NPE.toBase64Url(s)), s);
  assert.equal(NPE.fromBase64Url('!!!bad!!!'), null);
  // обычный base64 с паддингом тоже принимается
  const std = btoaSafe('abc'); // в тесте: Buffer.from('abc').toString('base64')
  assert.equal(NPE.fromBase64Url(std), 'abc');
});

test('buildShareUrl сохраняет прочие параметры', () => {
  const p = NPE.createSamplePolicy();
  const u = new URL(NPE.buildShareUrl('http://localhost/index.html?a=1', p), 'http://localhost/');
  assert.equal(u.searchParams.get('a'), '1');
  const yaml = NPE.fromBase64Url(u.searchParams.get('np'));
  assert.deepStrictEqual(NPE.yamlToPolicy(yaml).policy, p);
});

test('readPolicyFromSearch', () => {
  assert.equal(NPE.readPolicyFromSearch('').absent, true);
  assert.equal(NPE.readPolicyFromSearch('?np=zz!!').ok, false);
  const p = NPE.createSamplePolicy();
  const np = encodeURIComponent(NPE.toBase64Url(NPE.policyToYaml(p)));
  assert.equal(NPE.readPolicyFromSearch('?np=' + np).ok, true);
});

test('bootstrap: валидный np восстанавливает политику', () => {
  const p = NPE.createSamplePolicy();
  const np = encodeURIComponent(NPE.toBase64Url(NPE.policyToYaml(p)));
  const dom = loadApp({ query: '?np=' + np });
  assert.deepStrictEqual(dom.window.NPE.getState(), p);
  dom.window.close();
});

test('bootstrap: мусор в np → баннер и sample', () => {
  const dom = loadApp({ query: '?np=%%%broken%%%' });
  const d = dom.window.document;
  assert.match(d.querySelector('#url-error').textContent, /Не удалось загрузить политику из ссылки:/);
  assert.equal(dom.window.NPE.getState().metadata.name, 'allow-web-and-dns');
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
```

(Хелпер `btoaSafe` в тесте заменить на `Buffer.from('abc').toString('base64')`.)

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `npm test`. Expected: FAIL (функции не определены).

- [ ] **Step 3: Реализовать в index.html**

По разделу «Реализация» выше. Debounce: модульная переменная `syncTimer`, `clearTimeout` перед новым `setTimeout(..., 300)`. `#url-error` — `<div id="url-error" hidden>` в разметке; показывать снятием `hidden` и установкой textContent.

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `npm test`. Expected: PASS (все тесты трёх задач).

- [ ] **Step 5: Commit**

```bash
git add index.html tests/yaml-url.test.mjs
git commit -m "feat: yaml codec, base64url url sync, bootstrap from np param"
```

---

### Task 4: Классификация peer-items, подписи чипов, модель колонок

**Files:**
- Modify: `/work/index.html` (секция «чистая логика»)
- Create: `/work/tests/classify.test.mjs`

**Interfaces:**
- Consumes: `NPE.normalizePolicy` (Task 2).
- Produces: `NPE.classifyPeer(peer) → 'any'|'sameNs'|'cluster'|'ipBlock'`; `NPE.chipLabel(peer, policyNs) → string`; `NPE.columnModel(state, dir) → {mode:'unrestricted'|'restricted', chips:[{ruleIdx,itemIdx,peer,zone,label}], denyAll:boolean, hiddenRulesCount:number}` (dir — `'ingress'|'egress'`).

Реализация (ровно это):
- `classifyPeer(peer)`: peer — не объект или пустой объект (нет известных ключей) → `'any'`; есть `ipBlock` → `'ipBlock'`; иначе есть `namespaceSelector` → `'cluster'`; иначе (есть `podSelector` или только неизвестные ключи) → `'sameNs'`.
- `chipLabel(peer, policyNs)` — форматы из раздела «Имена и сигнатуры»:
  - рендер меток: `Object.entries` → `k=v` через `, `;
  - рендер выражений: `key Op v1,v2` (values через `, `); для Exists/DoesNotExist — просто `key Op`; метки и выражения соединять через `; `;
  - `'sameNs'` пустой селектор → `все поды namespace ${policyNs || '(без namespace)'}`;
  - `'cluster'`: имя NS — значение метки `kubernetes.io/metadata.name`; есть → `в NS ${имя}`; нет, но метки есть → `в NS ${рендер меток}`; namespaceSelector пустой `{}`/отсутствует при presence peer'а... (peer с namespaceSelector всегда есть по classifyPeer) — пустой → `весь кластер`; podSelector присутствует → дописать ` поды ${рендер podSelector}`;
  - `'ipBlock'`: `${cidr}` + при непустом except ` (кроме ${except.join(', ')})`;
  - `'any'` → `Любой трафик`.
- `columnModel(state, dir)`:
  - `rules = (dir==='ingress' ? state.spec.ingress : state.spec.egress) ?? []`;
  - `restricted = (state.spec.policyTypes ?? []).includes(dir==='ingress' ? 'Ingress' : 'Egress')`;
  - не restricted → `{mode:'unrestricted', chips:[], denyAll:false, hiddenRulesCount: rules.length}`;
  - restricted: для каждого правила `i`: `items = rule[dir==='ingress'?'from':'to'] ?? []`; если `items.length===0` → чип `{ruleIdx:i, itemIdx:-1, peer:undefined, zone:'any', label:'Любой трафик'}`; иначе по одному чипу на item с `zone=classifyPeer(item)`, `label=chipLabel(item, state.metadata.namespace ?? '')`;
  - `denyAll = rules.length === 0`; `hiddenRulesCount = 0`.

- [ ] **Step 1: Падающие тесты**

Создать `/work/tests/classify.test.mjs`. Ключевые ассерты:

```js
test('classifyPeer', () => {
  assert.equal(NPE.classifyPeer(undefined), 'any');
  assert.equal(NPE.classifyPeer({}), 'any');
  assert.equal(NPE.classifyPeer({ ipBlock: { cidr: '10.0.0.0/8' } }), 'ipBlock');
  assert.equal(NPE.classifyPeer({ namespaceSelector: {} }), 'cluster');
  assert.equal(NPE.classifyPeer({ namespaceSelector: {}, podSelector: {} }), 'cluster');
  assert.equal(NPE.classifyPeer({ podSelector: { matchLabels: { a: 'b' } } }), 'sameNs');
});

test('chipLabel — пример с kube-dns и остальные форматы', () => {
  const dns = { namespaceSelector: { matchLabels: { 'kubernetes.io/metadata.name': 'kube-system' } },
                podSelector: { matchLabels: { 'k8s-app': 'kube-dns' } } };
  assert.equal(NPE.chipLabel(dns, 'default'), 'в NS kube-system поды k8s-app=kube-dns');
  assert.equal(NPE.chipLabel({ podSelector: { matchLabels: { role: 'frontend' } } }, 'default'), 'role=frontend');
  assert.equal(NPE.chipLabel({ podSelector: {} }, 'default'), 'все поды namespace default');
  assert.equal(NPE.chipLabel(undefined, 'default'), 'Любой трафик');
  assert.equal(NPE.chipLabel({ ipBlock: { cidr: '203.0.113.0/24', except: ['10.0.0.0/8'] } }, 'x'), '203.0.113.0/24 (кроме 10.0.0.0/8)');
  assert.equal(NPE.chipLabel({ podSelector: { matchLabels: { a: 'b' }, matchExpressions: [{ key: 'tier', operator: 'In', values: ['front', 'back'] }] } }, 'x'), 'a=b; tier In front,back');
  assert.equal(NPE.chipLabel({ namespaceSelector: {} }, 'x'), 'весь кластер');
});

test('columnModel на примере', () => {
  const p = NPE.createSamplePolicy();
  const ing = NPE.columnModel(p, 'ingress');
  assert.equal(ing.mode, 'restricted');
  assert.equal(ing.denyAll, false);
  assert.equal(ing.chips.length, 2);
  assert.deepEqual(ing.chips.map(c => c.zone), ['sameNs', 'ipBlock']);
  assert.equal(ing.chips[0].label, 'role=frontend');
  const egr = NPE.columnModel(p, 'egress');
  assert.equal(egr.chips.length, 1);
  assert.equal(egr.chips[0].zone, 'cluster');
  assert.equal(egr.chips[0].label, 'в NS kube-system поды k8s-app=kube-dns');
});

test('columnModel: граневые случаи', () => {
  const base = NPE.createSamplePolicy();
  const un = NPE.columnModel({ ...base, spec: { ...base.spec, policyTypes: [] } }, 'ingress');
  assert.equal(un.mode, 'unrestricted');
  assert.equal(un.hiddenRulesCount, 2);
  const deny = NPE.columnModel({ ...base, spec: { ...base.spec, policyTypes: ['Ingress'], ingress: [] } }, 'ingress');
  assert.equal(deny.denyAll, true);
  assert.deepEqual(deny.chips, []);
  const noFrom = NPE.columnModel({ ...base, spec: { ...base.spec, policyTypes: ['Ingress'], ingress: [ { ports: [{ protocol: 'TCP', port: 80 }] } ] } }, 'ingress');
  assert.equal(noFrom.chips.length, 1);
  assert.equal(noFrom.chips[0].zone, 'any');
  assert.equal(noFrom.chips[0].itemIdx, -1);
  const emptyRule = NPE.columnModel({ ...base, spec: { ...base.spec, policyTypes: ['Ingress'], ingress: [{}] } }, 'ingress');
  assert.equal(emptyRule.chips[0].zone, 'any');
  assert.equal(emptyRule.denyAll, false);
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `npm test`. Expected: FAIL.

- [ ] **Step 3: Реализовать в index.html**

По описанию выше; экспортировать три функции в `window.NPE`.

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `npm test`. Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add index.html tests/classify.test.mjs
git commit -m "feat: peer classification, chip labels, column model"
```

---

### Task 5: Рендер схемы — колонки, зоны, чипы, баннеры, стрелки

**Files:**
- Modify: `/work/index.html` (секция «DOM-рендер», CSS, разметка)
- Create: `/work/tests/diagram.test.mjs`

**Interfaces:**
- Consumes: `NPE.columnModel`, `NPE.chipLabel`, `NPE.setState`, `NPE.getState`, `NPE.render` (Task 3/4); DOM-контракт из заголовка плана.
- Produces: реализация `render()` (тело вместо заглушки Task 3); поведение `.chip-remove`, `#ptype-*`, `#pod-selector-summary` (пока — заглушки, которые заменит Task 6/7: `#pod-selector-summary` кликабельна, но обработчик откроет модалку только в Task 7 — в этой задаче кнопка есть, обработчик пустой).

Реализация (ровно это):
- `render()` строит содержимое `#diagram` (полная перестроение из `state`):
  - для каждой стороны (`ingress`, `egress`) — `.col[data-dir]`: заголовок `h2` («Ingress»/«Egress»), `.any-banner[data-dir]` (показывается, если среди чипов есть `zone==='any'`; текст `Весь трафик`), три `.slice-card[data-zone]` в порядке `outside|sameNs|cluster` с `h3` («Вне кластера», «В том же Namespace», «Внутри кластера»), `.chip-list` с чипами зоны, `.add-rule-btn[data-dir][data-zone]` («+ Правило»); `.col-banner[data-dir]`: при `mode==='unrestricted'` текст `Разрешён весь трафик`; при `restricted && denyAll` текст `Весь трафик запрещён`; иначе banner скрыт (`hidden`); `.hidden-rules-note[data-dir]` при `mode==='unrestricted' && hiddenRulesCount>0`: `правила сохранены, но не применяются (${hiddenRulesCount})`.
  - чип: `.chip[data-rule-idx][data-item-idx]` c `.chip-label` (textContent = label), `.chip-edit` (button, текст `✎`, aria-label `Изменить правило`), `.chip-remove` (button, текст `✕`, aria-label `Убрать правило из зоны`).
  - центр — `#pod-card`: `#pod-name` = `metadata.name || '(без имени)'`; `#pod-ns` = `metadata.namespace || '(без namespace)'`; `#pod-selector-summary` — button с текстом сводки podSelector (формат из заголовка плана; пусто → `все поды`); чекбоксы `#ptype-ingress`/`#ptype-egress` (checked = тип в policyTypes; при `change`: тип переключается в policyTypes (добавить/убрать, порядок `['Ingress','Egress']`), затем `setState(state)`; правила НЕ трогаются).
  - стрелки: `svg#arrows` (absolute, pointer-events none) поверх `#diagram`; после сборки DOM посчитать `getBoundingClientRect()` карточек зон и `#pod-card` относительно `#diagram`; для каждой из 6 зон — `path` от грани карточки зоны к грани pod-карточки (направление: ingress → к поду, egress от пода); класс `arrow arrow-ingress|arrow-egress`, `marker-end` со стрелкой (`<defs><marker>`); пересчёт на `resize` окна и через `ResizeObserver` (guard `typeof ResizeObserver !== 'undefined'`). GUARD: если все rect нулевые (jsdom) — использовать фиксированные fallback-координаты (левая колонка x≈0, правая x≈ширина контейнера или 1000, центр — посередине), `d` никогда не должен содержать `NaN`.
- `.chip-remove` (click): удалить peer-item с `(ruleIdx,itemIdx)` из `from`/`to` правила; если массив стал пуст — удалить ключ `from`/`to` целиком (правило остаётся = «любой источник»); `setState`.
- Баннеры и пометки (`.col-banner`, `.any-banner`, `.hidden-rules-note`) ВСЕГДА присутствуют в DOM после рендера; видимость переключается свойством `hidden`, текст выставляется всегда.
- Кнопки `.add-rule-btn` и `.chip-edit` в этой задаче вешают пустые обработчики-заглушки (`/* Task 6 */`), классы/атрибуты уже по контракту.
- CSS: только структурная базовая раскладка (grid: `1fr auto 1fr`, min-width 1100px на обёртке, горизонтальный скролл); финальная косметика — Task 9.

- [ ] **Step 1: Падающие тесты рендера**

Создать `/work/tests/diagram.test.mjs`. Ключевые ассерты (хелперы: `const dom = loadApp(); const { window } = dom; const d = window.document;`):

```js
test('пример отрисован: колонки, зоны, чипы', () => {
  const cards = d.querySelectorAll('.slice-card');
  assert.equal(cards.length, 6);
  assert.equal(d.querySelector('.slice-card[data-dir="ingress"][data-zone="outside"] h3').textContent, 'Вне кластера');
  const ingChips = d.querySelectorAll('.slice-card[data-dir="ingress"] .chip');
  assert.equal(ingChips.length, 2);
  assert.equal(d.querySelector('.slice-card[data-dir="ingress"][data-zone="sameNs"] .chip-label').textContent, 'role=frontend');
  assert.equal(d.querySelector('.slice-card[data-dir="egress"][data-zone="cluster"] .chip-label').textContent, 'в NS kube-system поды k8s-app=kube-dns');
  assert.equal(d.querySelector('#pod-name').textContent, 'allow-web-and-dns');
  assert.equal(d.querySelector('#ptype-ingress').checked, true);
});

test('стрелки есть и без NaN при нулевых rect', () => {
  const paths = d.querySelectorAll('#arrows path');
  assert.ok(paths.length >= 6);
  for (const p of paths) assert.ok(!/NaN/.test(p.getAttribute('d') || ''));
});

test('снятие policyTypes: баннер + пометка, правила остаются', () => {
  const cb = d.querySelector('#ptype-ingress');
  cb.checked = false;
  cb.dispatchEvent(new window.Event('change', { bubbles: true }));
  assert.equal(NPE.getState().spec.ingress.length, 2);
  assert.ok(!NPE.getState().spec.policyTypes.includes('Ingress'));
  assert.equal(d.querySelector('.col-banner[data-dir="ingress"]').textContent, 'Разрешён весь трафик');
  assert.match(d.querySelector('.hidden-rules-note[data-dir="ingress"]').textContent, /\(2\)/);
  cb.checked = true;
  cb.dispatchEvent(new window.Event('change', { bubbles: true }));
  assert.equal(d.querySelectorAll('.slice-card[data-dir="ingress"] .chip').length, 2);
});

test('deny-all и allow-all баннеры', () => {
  NPE.setState(NPE.normalizePolicy({ metadata: { name: 't' }, spec: { policyTypes: ['Ingress'], ingress: [] } }).policy);
  assert.equal(d.querySelector('.col-banner[data-dir="ingress"]').textContent, 'Весь трафик запрещён');
  assert.ok(d.querySelector('.hidden-rules-note[data-dir="ingress"]').hidden);
});

test('удаление последнего peer-item оставляет правило «любой источник»', () => {
  const chip = d.querySelector('.slice-card[data-dir="ingress"][data-zone="sameNs"] .chip');
  chip.querySelector('.chip-remove').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  const rule = NPE.getState().spec.ingress[0];
  assert.ok(!('from' in rule));
  assert.ok(rule.ports);
  assert.equal(d.querySelector('.any-banner[data-dir="ingress"]').textContent, 'Весь трафик');
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `npm test`. Expected: FAIL (render — заглушка).

- [ ] **Step 3: Реализовать render в index.html**

По описанию выше. Собира DOM через `document.createElement`/`innerHTML`-фрагменты с экранированием текстов (textContent для подписей). Стрелки — отдельная функция `drawArrows()`, вызывается из `render()` и на resize.

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `npm test`. Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add index.html tests/diagram.test.mjs
git commit -m "feat: diagram render — columns, slices, chips, banners, arrows"
```

---

### Task 6: Модальное окно правила (peer-items + порты + валидация)

**Files:**
- Modify: `/work/index.html` (разметка `#modal-rule`, секция «модалки», wiring заглушек из Task 5)
- Create: `/work/tests/rule-modal.test.mjs`

**Interfaces:**
- Consumes: `NPE.validatePolicy`, `NPE.setState`, `NPE.getState`, DOM-контракт `.peer-item/.peer-type/.peer-labels/.peer-exprs/.peer-ipblock/.ports-section/.ports-all/.port-row/.port-mode/.port-num/.port-name/.port-end/.port-proto/.btn-apply/.btn-cancel/.btn-del-rule/.btn-add-peer/.btn-add-port`, `.add-rule-btn`, `.chip-edit`.
- Produces: `openRuleModal(dir, opts)` — внутренняя функция (в `window.NPE` НЕ экспортируется; тесты ходят через DOM); поведение кнопок `+ Правило` и `✎`.

Реализация (ровно это):
- Разметка: оверлей `#modal-rule` (class `open` = виден), внутри `.panel` с `.modal-title`, `.modal-errors`, секции и футером кнопок. Esc и клик по оверлею (не по `.panel`) — закрыть без применения.
- `openRuleModal(dir, {ruleIdx, itemIdx, presetZone})`:
  - draft — глубокая копия правила `state.spec[dir][ruleIdx]` (или нового: `{ [dir==='ingress'?'from':'to']: [presetPeer(presetZone)] }`, где presetPeer: `sameNs → {podSelector:{}}`, `cluster → {namespaceSelector:{}}`, `ipBlock → {ipBlock:{cidr:''}}`, `any/undefined → {}`; `presetZone==='ipBlock'` также даёт cidr-инпут);
  - заголовок: `Правило: Ingress` / `Правило: Egress`; секция peer'ов: `Источники` / `Назначения`;
  - на каждый peer — `.peer-item` с `select.peer-type` (options: `sameNs` «Поды в этом же Namespace», `cluster` «Поды в других Namespace», `ipBlock` «IP-блок», `any` «Любой трафик»); смена типа перерисовывает поля этого item'а (draft обновляется):
    - `sameNs`: редактор podSelector (метки + выражения — общий билдер `.peer-labels`/`.peer-exprs`, будет переиспользован в Task 7);
    - `cluster`: namespaceSelector (метки+выражения) + чекбокс «конкретный podSelector» + при включении podSelector-редактор; если у редактируемого peer'а podSelector есть и не пуст — чекбокс включён сразу;
    - `ipBlock`: input cidr + список «кроме» (строки + «Добавить исключение»/удаление);
    - `any`: без полей;
  - `.btn-add-peer` («Добавить источник»/«Добавить назначение») — добавить peer типа `sameNs`; у каждого `.peer-item` есть `.peer-del` (удалить peer из draft; удаление последнего peer'а допустимо — правило станет «любой источник»);
  - секция `.ports-section`: чекбокс `.ports-all` («Все порты»; checked, если у правила нет `ports`); `.port-row` на каждый порт: `select.port-mode` (`num` «Число» / `name` «Имя»; переключает видимость `.port-num`/`.port-name`), `input.port-num` (number, min 1, max 65535), `input.port-name` (text), `input.port-end` (number), `select.port-proto` (`''` «Не указан», TCP, UDP, SCTP); `.btn-add-port` («Добавить порт») добавляет строку `{port: '', protocol: 'TCP'}` и снимает `.ports-all`;
  - `.btn-del-rule` («Удалить правило») — только при редактировании существующего;
  - `.btn-cancel` — закрыть без применения.
- Сбор draft с DOM при каждом изменении поля (input/change) хранить в JS-объекте, а не парсить DOM при apply — DOM только source-of-truth для ввода, draft обновляется обработчиками.
- Apply: собрать правило из draft ( канонический порядок ключей; пустые контейнеры вырезать; peer по типу: sameNs → `{podSelector}`, cluster → `{namespaceSelector, podSelector?}`, ipBlock → `{ipBlock:{cidr, except?}}`, any → `{}`; правило: `from|to` (если все peer'ы... — ключ `from`/`to` всегда присутствует, если есть хотя бы один peer; если peer'ов нет — ключа нет), `ports`); валидация: подставить правило в копию политики и вызвать `NPE.validatePolicy`; ошибки → показать в `.modal-errors` (тексты через `; `), apply блокируется (модалка остаётся открыта); ок → мутация state: `ruleIdx!=null` → заменить; иначе → push; если правило новое и policyTypes стороны не содержит тип → добавить тип в policyTypes; `setState`; закрыть.
- Удаление правила: `state.spec[dir].splice(ruleIdx,1)`; `setState`; закрыть.
- Wiring: `.add-rule-btn[data-dir][data-zone]` → `openRuleModal(dir, {presetZone: zone})`; `.chip-edit[data-rule-idx][data-item-idx]` на чипе → `openRuleModal(dir, {ruleIdx, itemIdx})` (открывает правило целиком; прокрутка к конкретному item не требуется).
- Общие билдеры редактора селектора (`.peer-labels`, `.peer-exprs`) сделать функциями `buildLabelsEditor(container, labelsObj, onChange)` и `buildExprsEditor(container, exprsArr, onChange)` — в Task 7 они переиспользуются для podSelector. Билдеры: если список пуст — одна пустая строка; билдер выражений включает кнопку `.btn-add-expr`; строки — `.label-row`/`.expr-row` по DOM-контракту.

- [ ] **Step 1: Падающие тесты модалки правила**

Создать `/work/tests/rule-modal.test.mjs`. Хелперы: `click(el)` = `el.dispatchEvent(new dom.window.MouseEvent('click',{bubbles:true}))`; `setVal(el, v)` = `el.value = v; el.dispatchEvent(new dom.window.Event('input',{bubbles:true})); el.dispatchEvent(new dom.window.Event('change',{bubbles:true}))`. Ключевые ассерты:

```js
test('+ Правило в ipBlock-зоне: пресет типа и создание правила', () => {
  click(d.querySelector('.add-rule-btn[data-dir="egress"][data-zone="outside"]'));
  assert.ok(d.querySelector('#modal-rule').classList.contains('open'));
  assert.equal(d.querySelector('#modal-rule .modal-title').textContent, 'Правило: Egress');
  assert.equal(d.querySelector('#modal-rule .peer-type').value, 'ipBlock');
  setVal(d.querySelector('#modal-rule .peer-ipblock-cidr'), '192.0.2.0/24');
  const portsAll = d.querySelector('#modal-rule .ports-all');
  portsAll.checked = false;
  portsAll.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
  click(d.querySelector('#modal-rule .btn-add-port'));
  setVal(d.querySelector('#modal-rule .port-row .port-num'), '443');
  setVal(d.querySelector('#modal-rule .port-row .port-proto'), 'TCP');
  click(d.querySelector('#modal-rule .btn-apply'));
  const egr = NPE.getState().spec.egress;
  assert.equal(egr.length, 2);
  assert.deepEqual(egr[1].to[0], { ipBlock: { cidr: '192.0.2.0/24' } });
  assert.deepEqual(egr[1].ports, [{ port: 443, protocol: 'TCP' }]);
  assert.equal(d.querySelector('.slice-card[data-dir="egress"][data-zone="outside"] .chip-label').textContent, '192.0.2.0/24');
});

test('валидация блокирует apply', () => {
  click(d.querySelector('.add-rule-btn[data-dir="ingress"][data-zone="outside"]'));
  setVal(d.querySelector('#modal-rule .peer-ipblock-cidr'), 'garbage');
  click(d.querySelector('#modal-rule .btn-apply'));
  assert.ok(d.querySelector('#modal-rule').classList.contains('open'));
  assert.ok(d.querySelector('#modal-rule .modal-errors').textContent.length > 0);
  assert.equal(NPE.getState().spec.ingress.length, 2);
  click(d.querySelector('#modal-rule .btn-cancel'));
  assert.ok(!d.querySelector('#modal-rule').classList.contains('open'));
});

test('авто-включение policyTypes при добавлении правила', () => {
  NPE.setState(NPE.normalizePolicy({ metadata: { name: 't' }, spec: { policyTypes: ['Egress'], egress: [] } }).policy);
  click(d.querySelector('.add-rule-btn[data-dir="ingress"][data-zone="sameNs"]'));
  setVal(d.querySelector('#modal-rule .peer-labels .label-key'), 'app');
  setVal(d.querySelector('#modal-rule .peer-labels .label-val'), 'web');
  click(d.querySelector('#modal-rule .btn-apply'));
  assert.ok(NPE.getState().spec.policyTypes.includes('Ingress'));
  assert.deepEqual(NPE.getState().spec.ingress[0].from[0].podSelector, { matchLabels: { app: 'web' } });
});

test('редактирование существующего правила через чип', () => {
  click(d.querySelector('.slice-card[data-dir="egress"][data-zone="cluster"] .chip-edit'));
  assert.equal(d.querySelector('#modal-rule .peer-type').value, 'cluster');
  const keyInput = [...d.querySelectorAll('#modal-rule .peer-labels .label-key')].find(i => i.value === 'kubernetes.io/metadata.name');
  assert.ok(keyInput);
  // меняем pod-метку k8s-app на core-dns
  const podKey = [...d.querySelectorAll('#modal-rule .peer-labels .label-key')].find(i => i.value === 'k8s-app');
  assert.ok(podKey);
  setVal(podKey.nextElementSibling, 'core-dns');
  click(d.querySelector('#modal-rule .btn-apply'));
  assert.equal(NPE.getState().spec.egress[0].to[0].podSelector.matchLabels['k8s-app'], 'core-dns');
  assert.equal(d.querySelector('.slice-card[data-dir="egress"][data-zone="cluster"] .chip-label').textContent, 'в NS kube-system поды k8s-app=core-dns');
});

test('удаление правила', () => {
  click(d.querySelector('.slice-card[data-dir="ingress"][data-zone="sameNs"] .chip-edit'));
  click(d.querySelector('#modal-rule .btn-del-rule'));
  assert.equal(NPE.getState().spec.ingress.length, 1);
  assert.ok(!d.querySelector('#modal-rule').classList.contains('open'));
});

test('esc закрывает без применения; add-peer добавляет sameNs', () => {
  click(d.querySelector('.add-rule-btn[data-dir="egress"][data-zone="sameNs"]'));
  click(d.querySelector('#modal-rule .btn-add-peer'));
  assert.equal(d.querySelectorAll('#modal-rule .peer-item').length, 2);
  d.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.ok(!d.querySelector('#modal-rule').classList.contains('open'));
  assert.equal(NPE.getState().spec.egress.length, 1);
});

test('удаление peer-item внутри модалки', () => {
  NPE.setState(NPE.normalizePolicy({ metadata: { name: 't' }, spec: { policyTypes: ['Ingress'], ingress: [ { from: [ { podSelector: { matchLabels: { a: 'b' } } }, { ipBlock: { cidr: '10.0.0.0/8' } } ] } ] } }).policy);
  click(d.querySelector('.slice-card[data-dir="ingress"][data-zone="sameNs"] .chip-edit'));
  assert.equal(d.querySelectorAll('#modal-rule .peer-item').length, 2);
  click(d.querySelectorAll('#modal-rule .peer-del')[1]);
  click(d.querySelector('#modal-rule .btn-apply'));
  assert.deepEqual(NPE.getState().spec.ingress[0].from, [{ podSelector: { matchLabels: { a: 'b' } } }]);
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `npm test`. Expected: FAIL.

- [ ] **Step 3: Реализовать модалку в index.html**

По описанию выше. Состояние draft держать в замыкании `openRuleModal`; обработчики вешать при сборке полей; при смене `.peer-type` — пересобрать поля item'а из draft.

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `npm test`. Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add index.html tests/rule-modal.test.mjs
git commit -m "feat: rule editor modal with peer items, ports, validation"
```

---

### Task 7: Модалка podSelector + шапка (имя/namespace) + синхронизация заголовка

**Files:**
- Modify: `/work/index.html` (разметка `#modal-selector`, шапка, wiring)
- Create: `/work/tests/header.test.mjs`

**Interfaces:**
- Consumes: `buildLabelsEditor`/`buildExprsEditor` (Task 6), `NPE.setState/getState/validatePolicy`, DOM-контракт (`#pod-selector-summary`, `#modal-selector`, `#policy-name`, `#policy-namespace`).
- Produces: `syncHeaderInputs()` — внутренняя функция (вызывается из bootstrap, «Пример», «Сбросить», после применения модалок); поведение `#pod-selector-summary`.

Реализация (ровно это):
- `#modal-selector` (class `open` = виден; Esc/оверлей — закрыть без применения): заголовок `Селектор пода (podSelector)`; `.modal-errors`; draft — глубокая копия `state.spec.podSelector ?? {}`; тела — переиспользуемые `buildLabelsEditor(.peer-labels, draft.matchLabels, onChange)` и `buildExprsEditor(.peer-exprs, draft.matchExpressions, onChange)` из Task 6; `.btn-apply` («Применить»), `.btn-cancel` («Отмена»).
- Apply: валидация — подставить draft podSelector в копию политики, `NPE.validatePolicy`; ошибки → `.modal-errors`,apply не происходит; ок → `state.spec.podSelector = draft` (пустой draft → ключ с `{}`), `setState`, закрыть.
- Шапка: `#policy-name`, `#policy-namespace` — на `input`: обновить `state.metadata.name`/`namespace` и вызвать `render()` + URL-sync НО НЕ перестраивать сам инпут (инпуты живут вне `#diagram`, `render()` их не трогает — проверить, что `render()` действительно трогает только `#diagram`); `syncHeaderInputs()` выставляет значения инпутов из state (вызывать при bootstrap, «Пример», «Сбросить», apply модалок, меняющих metadata).
- `#pod-selector-summary` (click) → открыть `#modal-selector`.

- [ ] **Step 1: Падающие тесты**

Создать `/work/tests/header.test.mjs`. Ключевые ассерты:

```js
test('ввод в шапке обновляет state и не теряет фокус', () => {
  const input = d.querySelector('#policy-name');
  input.focus();
  setVal(input, 'новый-имя');
  assert.equal(NPE.getState().metadata.name, 'новый-имя');
  assert.equal(d.querySelector('#pod-name').textContent, 'новый-имя');
  assert.equal(d.activeElement, input);
});

test('модалка podSelector: правка меток', () => {
  click(d.querySelector('#pod-selector-summary'));
  assert.ok(d.querySelector('#modal-selector').classList.contains('open'));
  assert.equal(d.querySelector('#modal-selector .modal-title').textContent, 'Селектор пода (podSelector)');
  // в примере уже есть метка app=web — меняем значение
  const val = d.querySelector('#modal-selector .label-row .label-val');
  setVal(val, 'api');
  click(d.querySelector('#modal-selector .btn-apply'));
  assert.equal(NPE.getState().spec.podSelector.matchLabels.app, 'api');
  assert.match(d.querySelector('#pod-selector-summary').textContent, /app=api/);
});

test('модалка podSelector: битое выражение блокирует apply', () => {
  click(d.querySelector('#pod-selector-summary'));
  click(d.querySelector('#modal-selector .btn-add-expr'));
  setVal(d.querySelector('#modal-selector .expr-row .expr-key'), 'tier');
  setVal(d.querySelector('#modal-selector .expr-row .expr-op'), 'In');
  // values пустые → невалидно
  click(d.querySelector('#modal-selector .btn-apply'));
  assert.ok(d.querySelector('#modal-selector').classList.contains('open'));
  assert.ok(d.querySelector('#modal-selector .modal-errors').textContent.length > 0);
  d.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
});
```

(Тест «Пример и Сбросить обновляют шапку» перенесён в Task 8 — кнопки там проводятся.)

Дополнительный DOM-контракт (зафиксировать): в `#modal-selector` и редакторах выражений — `.btn-add-expr` («Добавить выражение»), `.expr-row` с `.expr-key` (input), `.expr-op` (select: In, NotIn, Exists, DoesNotExist), `.expr-values` (input, через запятую), `.expr-del` (кнопка удаления). В Task 6 этот же билдер использовать для выражений peer-селекторов (классы те же, контейнеры — `.peer-exprs`).

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `npm test`. Expected: FAIL.

- [ ] **Step 3: Реализовать в index.html**

По описанию выше; если в Task 6 выражения были сделаны с другими классами — привести к DOM-контракту выше (правка Task 6 выполняется в этом же коммите).

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `npm test`. Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add index.html tests/header.test.mjs
git commit -m "feat: podSelector modal and header sync"
```

---

### Task 8: YAML-модалка, «Копировать ссылку», «Пример», «Сбросить», тост

**Files:**
- Modify: `/work/index.html` (разметка `#modal-yaml`, `#toast`, wiring шапки)
- Create: `/work/tests/extras.test.mjs`

**Interfaces:**
- Consumes: `NPE.policyToYaml/yamlToPolicy/setState/getState/createSamplePolicy/buildShareUrl`; `syncHeaderInputs()` (Task 7).
- Produces: поведение `#btn-yaml`, `#btn-copy`, `#btn-sample`, `#btn-reset`; тост `#toast`.

Реализация (ровно это):
- `#modal-yaml`: при открытии `.btn-yaml` —-fill `#yaml-text` значением `policyToYaml(getState())` (при каждом открытии заново; пока модалка открыта, внешние изменения state её НЕ перезаписывают); `.btn-apply` («Применить»): `yamlToPolicy(text)` → ok: `setState(policy)`, `syncHeaderInputs()`, закрыть; fail: `.yaml-error` (элемент под textarea) = текст ошибки, модалка остаётся открыта; `.btn-cancel`/Esc/оверлей — закрыть.
- `#btn-copy` («Копировать ссылку»): `url = buildShareUrl(location.href, getState())`; если `navigator.clipboard?.writeText` существует — вызвать, затем тост `Ссылка скопирована`; иначе — `window.prompt('Скопируйте ссылку:', url)` (fallback для file:// без clipboard). Тост: `#toast` — получить класс `show`, текст из константы, скрыть через ~2.5s (setTimeout; в тестах проверку таймера не делать).
- `#btn-sample` («Пример»): `setState(createSamplePolicy())`; `syncHeaderInputs()`.
- `#btn-reset` («Сбросить»): `if (window.confirm('Сбросить политику к примеру?')) { setState(createSamplePolicy()); syncHeaderInputs(); }`.

- [ ] **Step 1: Падающие тесты**

Создать `/work/tests/extras.test.mjs`. Ключевые ассерты:

```js
test('yaml-модалка: отражает state и применяет правки', () => {
  click(d.querySelector('#btn-yaml'));
  assert.ok(d.querySelector('#modal-yaml').classList.contains('open'));
  assert.match(d.querySelector('#yaml-text').value, /name: allow-web-and-dns/);
  // внешнее изменение не перезаписывает textarea
  NPE.setState(NPE.normalizePolicy({ metadata: { name: 'другая' }, spec: {} }).policy);
  assert.match(d.querySelector('#yaml-text').value, /name: allow-web-and-dns/);
  setVal(d.querySelector('#yaml-text'), d.querySelector('#yaml-text').value.replace('name: allow-web-and-dns', 'name: из-yaml'));
  click(d.querySelector('#modal-yaml .btn-apply'));
  assert.equal(NPE.getState().metadata.name, 'из-yaml');
  assert.ok(!d.querySelector('#modal-yaml').classList.contains('open'));
});

test('yaml-модалка: ошибка парсинга не ломает state', () => {
  const before = JSON.stringify(NPE.getState());
  click(d.querySelector('#btn-yaml'));
  setVal(d.querySelector('#yaml-text'), '{{[[');
  click(d.querySelector('#modal-yaml .btn-apply'));
  assert.ok(d.querySelector('#modal-yaml').classList.contains('open'));
  assert.ok(d.querySelector('#yaml-error').textContent.length > 0);
  assert.equal(JSON.stringify(NPE.getState()), before);
  d.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
});

test('копирование ссылки: fallback prompt содержит np', () => {
  let prompted = null;
  dom.window.prompt = (msg, def) => { prompted = def; return null; };
  Object.defineProperty(dom.window.navigator, 'clipboard', { value: undefined, configurable: true });
  click(d.querySelector('#btn-copy'));
  assert.ok(prompted && prompted.includes('np='));
  const np = new URL(prompted).searchParams.get('np');
  assert.equal(NPE.yamlToPolicy(NPE.fromBase64Url(np)).policy.metadata.name, 'allow-web-and-dns');
});

test('тост показывается при копировании', () => {
  click(d.querySelector('#btn-copy'));
  const toast = d.querySelector('#toast');
  assert.match(toast.textContent, /Ссылка скопирована/);
  assert.ok(toast.classList.contains('show'));
});

test('Пример обновляет state и шапку', () => {
  setVal(d.querySelector('#policy-name'), 'ла-ла');
  click(d.querySelector('#btn-sample'));
  assert.equal(NPE.getState().metadata.name, 'allow-web-and-dns');
  assert.equal(d.querySelector('#policy-name').value, 'allow-web-and-dns');
});

test('сброс с подтверждением и без', () => {
  NPE.setState(NPE.normalizePolicy({ metadata: { name: 'временная' }, spec: {} }).policy);
  dom.window.confirm = () => false;
  click(d.querySelector('#btn-reset'));
  assert.equal(NPE.getState().metadata.name, 'временная');
  dom.window.confirm = () => true;
  click(d.querySelector('#btn-reset'));
  assert.equal(NPE.getState().metadata.name, 'allow-web-and-dns');
});
```

Реализация тоста: текст всегда `Ссылка скопирована` (обе ветки — clipboard и prompt), класс `show` на `#toast` на ~2.5s.

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `npm test`. Expected: FAIL.

- [ ] **Step 3: Реализовать в index.html**

По описанию выше.

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `npm test`. Expected: PASS (весь набор).

- [ ] **Step 5: Commit**

```bash
git add index.html tests/extras.test.mjs
git commit -m "feat: yaml modal, copy link, sample/reset, toast"
```

---

### Task 9: Визуальная полировка и приёмка

**Files:**
- Modify: `/work/index.html` (только CSS и, если нужно, классы стрелок)
- Create: `/work/tests/e2e.test.mjs` (сквозной smoke-тест)

**Interfaces:**
- Consumes: всё из Tasks 1–8.
- Produces: финальный вид; smoke-тест полного цикла.

Реализация (ровно это):
- CSS-проход (без изменения JS-логики, кроме случаев, когда класс не был проставлен раньше — добавить):
  - палитра Carbon-light: фон страницы `#f4f4f4`, карточки белые, радиус 8px, лёгкая тень `0 1px 3px rgba(0,0,0,.12)`; акцент кнопок `#0f62fe` (белый текст), второстепенные кнопки — ghost (прозрачный фон, рамка `#0f62fe`, текст `#0f62fe`);
  - чипы: зелёная тинт-палитра (фон `#defbe6`, текст `#0e6027`, рамка `#a7f0ba`), радиус 4px; кнопки ✎/✕ внутри чипа — полупрозрачные, hover显眼но;
  - баннеры: «Разрешён весь трафик» — зелёная тинт; «Весь трафик запрещён» — красная тинт (фон `#fff1f1`, текст `#da1e28`); `.hidden-rules-note` — серый мелкий текст;
  - заголовки зон/колонок: жирные, 14–16px; карточка `#pod-card` — акцентная рамка 2px `#0f62fe`, по центру, min-width 220px;
  - стрелки: `path.arrow-ok` — `stroke:#0f9960; stroke-width:2; fill:none` (сплошные); `path.arrow-deny` — `stroke:#8a8a8a; stroke-dasharray:6 4`; класс проставлять в `drawArrows()` по состоянию стороны (unrestricted или есть чипы → ok; denyAll → deny); marker-end красить под цвет (два маркера: зелёный и серый);
  - модалки: оверлей `rgba(15,15,15,.5)`, `.panel` белая, радиус 8px, max-width 640px, max-height 85vh, overflow auto; футер кнопок — flex, gap 8px;
  - шапка: flex-строка (заголовок слева, инпуты и кнопки справа), фон белый, нижняя рамка;
  - шрифты: системный стек `-apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif`; БЕЗ внешних шрифтов;
  - адаптив: обёртка `#diagram` — `min-width:1100px`, родитель `overflow-x:auto`;
  - `:focus-visible` — outline `2px solid #0f62fe`, offset 1px.
- Smoke-тест `/work/tests/e2e.test.mjs` — полный пользовательский цикл без модалок-деталей:
  1. загрузить приложение с `?np=` от handmade политики (egress в `outside` зону с ipBlock + egress в `cluster` зону);
  2. assert: чипы на месте, `#arrows path` ≥ 6 без NaN;
  3. `syncUrlNow()` → достать np → декодировать → политика эквивалентна исходной (round-trip через URL);
  4. снять `#ptype-egress` → баннер «Разрешён весь трафик», правила в state остались;
  5. удалить чип → пересчитать URL → открыть НОВЫЙ dom с этим np → состояние совпадает.

- [ ] **Step 1: Падающий smoke-тест**

Создать `/work/tests/e2e.test.mjs` по описанию цикла выше. Run: `npm test` — новые ассерты могут падать (классы `arrow-ok/arrow-deny` ещё не проставлены).

- [ ] **Step 2: CSS-проход и классы стрелок**

Применить описанный CSS; в `drawArrows()` проставить `arrow-ok`/`arrow-deny` и соответствующие маркеры.

- [ ] **Step 3: Полный прогон**

Run: `npm test`. Expected: PASS (все тесты всех задач).

- [ ] **Step 4: Ручная приёмка (артефакты для пользователя)**

- Запустить `python3 -m http.server 8080 -d /work` в фоне, `curl -s http://localhost:8080/index.html | head -5` — 200/HTML.
- Проверить отсутствие внешних ресурсов: `grep -nE '<script[^>]+src=|<link[^>]+href=' /work/index.html` — пусто (только инлайн).
- Остановить сервер.
- В summary для пользователя: чеклист приёмки из спеки (пункты 1–9) для ручной проверки в браузере.

- [ ] **Step 5: Commit**

```bash
git add index.html tests/e2e.test.mjs
git commit -m "feat: visual polish and e2e smoke test"
```

---

## Приёмка против спеки (сводно)

Пункты 1–9 чеклиста спеки покрываются так: 1 — Task 9 Step 4; 2 — Task 5 (рендер примера, kube-dns чип); 3 — Task 5 (тест policyTypes); 4 — Task 6 (тесты модалки по зонам); 5 — Task 6/7 (правка чипа/селектора меняет state и чипы); 6 — Task 3 + Task 8 (copy) + Task 9 (e2e round-trip); 7 — Task 3 (мусорный np); 8 — Task 8 (yaml-модалка); 9 — Task 5 (chip-remove) + Task 6 (удаление правила).
