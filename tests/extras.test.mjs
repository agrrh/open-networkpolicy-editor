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

test('копирование ссылки: fallback prompt содержит np', () => {
  const { dom, d, NPE } = setup();
  let prompted = null;
  dom.window.prompt = (msg, def) => { prompted = def; return null; };
  Object.defineProperty(dom.window.navigator, 'clipboard', { value: undefined, configurable: true });
  click(dom, d.querySelector('#btn-copy'));
  assert.ok(prompted && prompted.includes('np='));
  const np = new URL(prompted).searchParams.get('np');
  assert.equal(NPE.yamlToPolicy(NPE.fromBase64Url(np)).policy.metadata.name, 'untitled-policy');
  dom.window.close();
});

test('тост показывается при копировании', () => {
  const { dom, d } = setup();
  click(dom, d.querySelector('#btn-copy'));
  const toast = d.querySelector('#toast');
  assert.match(toast.textContent, /Link copied/);
  assert.ok(toast.classList.contains('show'));
  dom.window.close();
});

test('сброс с подтверждением и без', () => {
  const { dom, d, NPE } = setup();
  NPE.setState(NPE.normalizePolicy({ metadata: { name: 'временная' }, spec: {} }).policy);
  dom.window.confirm = () => false;
  click(dom, d.querySelector('#btn-reset'));
  assert.equal(NPE.getState().metadata.name, 'временная');
  dom.window.confirm = () => true;
  click(dom, d.querySelector('#btn-reset'));
  assert.equal(NPE.getState().metadata.name, 'untitled-policy');
  dom.window.close();
});

// ===== Download =====

function stubDownload(dom) {
  const captured = { blob: null, anchor: null };
  dom.window.URL.createObjectURL = b => { captured.blob = b; return 'blob:mock'; };
  dom.window.URL.revokeObjectURL = () => {};
  const origClick = dom.window.HTMLAnchorElement.prototype.click;
  dom.window.HTMLAnchorElement.prototype.click = function () {
    captured.anchor = { download: this.download, href: this.href };
  };
  return { captured, restore: () => { dom.window.HTMLAnchorElement.prototype.click = origClick; } };
}

test('Download: инициализирует загрузку файла с текущим YAML', async () => {
  const { dom, d } = setup();
  const stub = stubDownload(dom);
  try {
    click(dom, d.querySelector('#btn-download'));
  } finally {
    stub.restore();
  }
  assert.ok(stub.captured.anchor, 'создан якорь и клик выполнен');
  assert.equal(stub.captured.anchor.download, 'untitled-policy.yaml', 'имя файла из metadata.name');
  assert.equal(stub.captured.anchor.href, 'blob:mock', 'href — object URL');
  assert.ok(stub.captured.blob instanceof dom.window.Blob, 'Blob создан');
  const text = await stub.captured.blob.text();
  assert.equal(text, d.querySelector('#yaml-text').value, 'содержимое — текущий YAML из панели');
  dom.window.close();
});

test('Download: имя политики с небезопасными символами очищается', () => {
  const { dom, d, NPE } = setup();
  NPE.setState(NPE.normalizePolicy({ metadata: { name: 'my/policy v2' }, spec: {} }).policy);
  const stub = stubDownload(dom);
  try {
    click(dom, d.querySelector('#btn-download'));
  } finally {
    stub.restore();
  }
  assert.equal(stub.captured.anchor.download, 'my-policy-v2.yaml');
  dom.window.close();
});

test('Download: без имени — fallback network-policy.yaml', () => {
  const { dom, d, NPE } = setup();
  NPE.setState(NPE.normalizePolicy({ metadata: { name: '' }, spec: {} }).policy);
  const stub = stubDownload(dom);
  try {
    click(dom, d.querySelector('#btn-download'));
  } finally {
    stub.restore();
  }
  assert.equal(stub.captured.anchor.download, 'network-policy.yaml');
  dom.window.close();
});

// ===== геометрия диаграммы (CSS) =====

test('CSS: боковое содержимое прижато к внешним краям, треки растягиваются', () => {
  const { dom, d } = setup();
  const css = [...d.querySelectorAll('style')].map(s => s.textContent).join('\n');
  assert.ok(css.includes('grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr)'), 'боковые треки 1fr');
  assert.ok(css.includes('.col[data-dir="ingress"] { align-items: flex-start; }'), 'левая колонка — к левому краю');
  assert.ok(css.includes('.col[data-dir="egress"] { align-items: flex-end; }'), 'правая колонка — к правому краю');
  assert.ok(/\.slice-card \{[^}]*max-width: 380px/.test(css), 'карточки ограничены шириной');
  assert.ok(/#diagram \{[^}]*padding: 0 32px/.test(css), 'отступ по краям области визуализации');
  assert.ok(/#viz \{[^}]*display: flex/.test(css), '#viz — flex-контейнер');
  assert.ok(/#diagram \{[^}]*flex: 1 0 auto/.test(css), 'диаграмма занимает всю свободную высоту');
  assert.ok(/\.col-inner \{[^}]*justify-content: space-between/.test(css), 'равномерное распределение элементов в пределах полосы');
  assert.ok(/\.col-inner \{[^}]*min-height: 80%/.test(css), 'распределение ограничено 80% высоты колонки');
  assert.ok(/\.col-inner \{[^}]*margin-top: auto/.test(css), 'полоса центрируется auto-отступами');
  assert.ok(!/\.col \{[^}]*justify-content/.test(css), 'у самой колонки распределения нет');
  assert.equal(d.querySelectorAll('.col > .col-inner').length, 2, 'у каждой колонки одна оболочка контента');
  assert.equal(d.querySelectorAll('.col-inner .slice-card').length, 6, 'карточки зон внутри оболочки');
  assert.ok(/#pod-card \{[^}]*align-self: center/.test(css), 'pod-карточка по вертикали по центру');
  assert.ok(!css.includes('.header-actions'), 'CSS шапочных действий больше нет');
  dom.window.close();
});