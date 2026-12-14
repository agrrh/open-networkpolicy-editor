import { JSDOM } from 'jsdom';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

export function loadApp({ url = 'http://localhost/index.html', query = '', systemDark, savedTheme } = {}) {
  return new JSDOM(html, {
    url: url + query,
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    beforeParse(window) {
      // управляемый matchMedia('(prefers-color-scheme: dark)') для тестов темы;
      // window.__themeMql.setMatches(v) эмулирует смену системной темы
      if (systemDark !== undefined) {
        const listeners = [];
        const mql = {
          media: '(prefers-color-scheme: dark)',
          matches: !!systemDark,
          onchange: null,
          addEventListener(type, fn) { if (type === 'change') listeners.push(fn); },
          removeEventListener() {},
          addListener(fn) { listeners.push(fn); },
          removeListener() {},
          dispatchEvent() { return true; },
        };
        mql.setMatches = v => {
          mql.matches = !!v;
          for (const fn of listeners) fn({ matches: mql.matches });
        };
        window.matchMedia = q => q === '(prefers-color-scheme: dark)' ? mql
          : { matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} };
        window.__themeMql = mql;
      }
      if (savedTheme !== undefined) window.localStorage.setItem('npe-theme', savedTheme);
    },
  });
}