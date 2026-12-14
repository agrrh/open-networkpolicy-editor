import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from './harness.mjs';

function themeOf(dom) {
  return dom.window.document.documentElement.getAttribute('data-theme');
}

test('без явного выбора тема следует системной (prefers-color-scheme)', () => {
  const dark = loadApp({ systemDark: true });
  assert.equal(themeOf(dark), 'dark', 'система тёмная — тема dark');
  dark.window.close();
  const light = loadApp({ systemDark: false });
  assert.equal(themeOf(light), 'light', 'система светлая — тема light');
  light.window.close();
});

test('сохранённый выбор пользователя важнее системной темы', () => {
  const dom = loadApp({ systemDark: true, savedTheme: 'light' });
  assert.equal(themeOf(dom), 'light', 'сохранённый light перебивает системный dark');
  dom.window.close();
});

test('клик по переключателю меняет тему и сохраняет выбор', () => {
  const dom = loadApp({ systemDark: false });
  const d = dom.window.document;
  const btn = d.querySelector('#app-theme');
  assert.ok(btn, 'переключатель темы есть в шапке');
  btn.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
  assert.equal(themeOf(dom), 'dark', 'переключилось в тёмную');
  assert.equal(dom.window.localStorage.getItem('npe-theme'), 'dark', 'выбор сохранён в localStorage');
  btn.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
  assert.equal(themeOf(dom), 'light', 'переключилось обратно в светлую');
  dom.window.close();
});

test('после явного выбора смена системной темы не перетирает выбор', () => {
  const dom = loadApp({ systemDark: false, savedTheme: 'light' });
  dom.window.__themeMql.setMatches(true);
  assert.equal(themeOf(dom), 'light', 'явный выбор сохраняется при смене системной темы');
  dom.window.close();
});

test('без явного выбора смена системной темы применяется сразу', () => {
  const dom = loadApp({ systemDark: false });
  dom.window.__themeMql.setMatches(true);
  assert.equal(themeOf(dom), 'dark', 'система стала тёмной — тема dark');
  dom.window.__themeMql.setMatches(false);
  assert.equal(themeOf(dom), 'light', 'система снова светлая — тема light');
  dom.window.close();
});

test('aria-label переключателя описывает действие (текущая тема светлая)', () => {
  const dom = loadApp({ systemDark: false });
  const btn = dom.window.document.querySelector('#app-theme');
  assert.equal(btn.getAttribute('aria-label'), 'Switch to dark theme');
  assert.equal(btn.title, 'Switch to dark theme');
  dom.window.close();
});

test('CSS: тёмная палитра через data-theme + color-scheme', () => {
  const dom = loadApp();
  const css = dom.window.document.querySelector('style').textContent;
  assert.match(css, /:root\[data-theme="dark"\]/, 'блок тёмной темы есть');
  assert.match(css, /:root\s*\{[^}]*color-scheme:\s*light/, 'color-scheme: light в :root');
  assert.match(css, /:root\[data-theme="dark"\]\s*\{[^}]*color-scheme:\s*dark/, 'color-scheme: dark в тёмной теме');
  dom.window.close();
});

test('CSS: светлая палитра (:root) сохраняет исходные цвета', () => {
  const dom = loadApp();
  const css = dom.window.document.querySelector('style').textContent;
  const root = css.match(/:root\s*\{[^}]*\}/)[0];
  assert.match(root, /--bg:\s*#f4f4f4/);
  assert.match(root, /--surface:\s*#fff/);
  assert.match(root, /--text:\s*#161616/);
  assert.match(root, /--accent:\s*#0f62fe/);
  assert.match(root, /--ok:\s*#0f9960/);
  assert.match(root, /--err:\s*#da1e28/);
  dom.window.close();
});

test('CSS: иконка переключателя показывает целевой режим', () => {
  const dom = loadApp();
  const css = dom.window.document.querySelector('style').textContent;
  assert.match(css, /:root\[data-theme="light"\]\s+\.app-theme-btn\s+\.icon-sun\s*\{\s*display:\s*none/,
    'в светлой теме скрыто солнце (показана луна — клик ведёт в dark)');
  assert.match(css, /:root\[data-theme="dark"\]\s+\.app-theme-btn\s+\.icon-moon\s*\{\s*display:\s*none/,
    'в тёмной теме скрыта луна (показано солнце — клик ведёт в light)');
  dom.window.close();
});