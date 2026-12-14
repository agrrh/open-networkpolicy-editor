import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from './harness.mjs';

function setup() {
  const dom = loadApp();
  return { dom, window: dom.window, d: dom.window.document, NPE: dom.window.NPE };
}

function click(dom, el) {
  el.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
}

function setVal(dom, el, v) {
  el.value = v;
  el.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  el.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
}

test('в шапке заголовок и ссылка GitHub; кнопки действий — в YAML-секции', () => {
  const { dom, d } = setup();
  assert.equal(d.querySelector('#policy-name'), null, 'поля metadata.name нет');
  assert.equal(d.querySelector('#policy-namespace'), null, 'поля metadata.namespace нет');
  const title = d.querySelector('.app-title');
  assert.ok(title, 'заголовок на месте');
  assert.equal(title.textContent, 'Open NetworkPolicy Editor');
  assert.equal(d.querySelector('#app-header .header-actions'), null, 'в шапке нет контейнера с кнопками');
  assert.equal(d.querySelector('#btn-sample'), null, 'кнопка Example убрана');
  for (const id of ['btn-reset', 'btn-copy', 'btn-download']) {
    const el = d.querySelector('#' + id);
    assert.ok(el, id + ' существует');
    assert.ok(el.closest('#yaml-panel'), id + ' внутри YAML-секции');
  }
  dom.window.close();
});

test('в шапке справа ссылка на GitHub: иконка-mark, подпись репозитория, target/rel', () => {
  const { dom, d } = setup();
  const links = d.querySelectorAll('#app-header a.app-github');
  assert.equal(links.length, 1, 'ровно одна ссылка на GitHub в шапке');
  const link = links[0];
  assert.equal(link.getAttribute('href'), 'https://github.com/agrrh/open-networkpolicy-editor');
  assert.equal(link.getAttribute('target'), '_blank');
  assert.match(link.getAttribute('rel') || '', /noopener/, 'rel содержит noopener');
  // доступное имя = видимая подпись (label-in-name), поэтому aria-label не дублирует
  assert.equal(link.getAttribute('aria-label'), null, 'без aria-label — доступное имя из видимого текста');
  assert.equal(link.textContent.trim(), 'agrrh/open-networkpolicy-editor', 'подпись = имя репозитория');
  assert.ok(link.querySelector('svg path'), 'иконка GitHub — inline SVG (без внешних зависимостей)');
  const css = d.querySelector('style').textContent;
  const ghCss = css.match(/\.app-github\s*\{[^}]*\}/)[0];
  assert.match(ghCss, /font-weight:\s*(700|bold)/, 'подпись выделена жирным');
  dom.window.close();
});

test('в шапке переключатель темы стоит перед ссылкой GitHub и прижат вправо', () => {
  const { dom, d } = setup();
  const btn = d.querySelector('#app-header #app-theme');
  const gh = d.querySelector('#app-header .app-github');
  assert.ok(btn, 'переключатель темы в шапке');
  assert.equal(btn.tagName, 'BUTTON');
  assert.ok(btn.querySelector('svg.icon-sun') && btn.querySelector('svg.icon-moon'), 'иконки солнца и луны');
  assert.ok(btn.compareDocumentPosition(gh) & dom.window.Node.DOCUMENT_POSITION_FOLLOWING,
    'переключатель стоит перед ссылкой GitHub');
  // правая группа (тема + GitHub) прижата вправо через margin-left: auto на первом элементе
  const css = d.querySelector('style').textContent;
  const btnCss = css.match(/\.app-theme-btn\s*\{[^}]*\}/)[0];
  assert.match(btnCss, /margin-left:\s*auto/, 'переключатель прижат вправо');
  dom.window.close();
});

test('модалка Edit: открывается карандашом — имя, неймспейс, лейблы, выражения', () => {
  const { dom, d, NPE } = setup();
  NPE.setState(NPE.normalizePolicy({ metadata: { name: 't', namespace: 'ns1' }, spec: { podSelector: { matchLabels: { app: 'web' } } } }).policy);
  click(dom, d.querySelector('#pod-edit'));
  const m = d.querySelector('#modal-edit');
  assert.ok(m, 'модалка Edit существует');
  assert.ok(m.classList.contains('open'), 'модалка открыта');
  assert.equal(m.querySelector('.modal-title').textContent, 'Edit');
  assert.equal(m.querySelector('#edit-name').value, 't', 'имя предзаполнено');
  assert.equal(m.querySelector('#edit-namespace').value, 'ns1', 'неймспейс предзаполнен');
  assert.equal(m.querySelector('.label-row .label-val').value, 'web', 'лейблы предзаполнены');
  assert.ok(m.querySelector('.btn-add-expr'), 'редактор выражений на месте');
  dom.window.close();
});

test('модалка Edit: Apply меняет имя, неймспейс и лейблы', () => {
  const { dom, d, NPE } = setup();
  NPE.setState(NPE.normalizePolicy({ metadata: { name: 't', namespace: 'ns1' }, spec: { podSelector: { matchLabels: { app: 'web' } } } }).policy);
  click(dom, d.querySelector('#pod-edit'));
  setVal(dom, d.querySelector('#edit-name'), 'new-name');
  setVal(dom, d.querySelector('#edit-namespace'), 'new-ns');
  setVal(dom, d.querySelector('#modal-edit .label-row .label-val'), 'api');
  click(dom, d.querySelector('#modal-edit .btn-apply'));
  const st = NPE.getState();
  assert.equal(st.metadata.name, 'new-name');
  assert.equal(st.metadata.namespace, 'new-ns');
  assert.equal(st.spec.podSelector.matchLabels.app, 'api');
  assert.ok(!d.querySelector('#modal-edit').classList.contains('open'), 'модалка закрыта');
  assert.equal(d.querySelector('#pod-name').textContent, 'new-name', 'карточка обновлена');
  assert.deepEqual([...d.querySelectorAll('#pod-labels .chip-sign')].map(e => e.textContent), ['pod:app=api']);
  dom.window.close();
});

test('модалка Edit: Cancel и Escape закрывают без изменений', () => {
  const { dom, d, NPE } = setup();
  NPE.setState(NPE.normalizePolicy({ metadata: { name: 't' } }).policy);
  click(dom, d.querySelector('#pod-edit'));
  setVal(dom, d.querySelector('#edit-name'), 'zzz');
  click(dom, d.querySelector('#modal-edit .btn-cancel'));
  assert.ok(!d.querySelector('#modal-edit').classList.contains('open'), 'Cancel закрыл');
  assert.equal(NPE.getState().metadata.name, 't', 'Cancel не сохранил');
  click(dom, d.querySelector('#pod-edit'));
  setVal(dom, d.querySelector('#edit-name'), 'zzz');
  d.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.ok(!d.querySelector('#modal-edit').classList.contains('open'), 'Escape закрыл');
  assert.equal(NPE.getState().metadata.name, 't', 'Escape не сохранил');
  dom.window.close();
});

test('модалка Edit: битое выражение блокирует Apply', () => {
  const { dom, d } = setup();
  click(dom, d.querySelector('#pod-edit'));
  click(dom, d.querySelector('#modal-edit .btn-add-expr'));
  setVal(dom, d.querySelector('#modal-edit .expr-row .expr-key'), 'tier');
  setVal(dom, d.querySelector('#modal-edit .expr-row .expr-op'), 'In');
  click(dom, d.querySelector('#modal-edit .btn-apply'));
  assert.ok(d.querySelector('#modal-edit').classList.contains('open'), 'модалка осталась открыта');
  assert.ok(d.querySelector('#modal-edit .modal-errors').textContent.length > 0, 'ошибка показана');
  d.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.ok(!d.querySelector('#modal-edit').classList.contains('open'));
  dom.window.close();
});

test('шапка строится один раз при bootstrap', () => {
  const { dom, d } = setup();
  assert.equal(d.querySelectorAll('.app-title').length, 1, 'ровно один заголовок');
  assert.equal(d.querySelectorAll('#app-header').length, 1, 'ровно одна шапка');
  assert.equal(d.querySelectorAll('#app-theme').length, 1, 'ровно один переключатель темы');
  assert.equal(d.querySelectorAll('#yaml-actions button').length, 3, 'ровно три кнопки в YAML-секции');
  dom.window.close();
});