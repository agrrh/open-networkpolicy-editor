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