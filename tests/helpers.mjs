// Хелпер для сравнения структур, приехавших из jsdom-реальма, с литералами теста:
// deepStrictEqual сверяет прототипы, а объекты из чужого realm их не совпадают.
export function plain(v) {
  return JSON.parse(JSON.stringify(v));
}