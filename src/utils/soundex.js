export function soundex(name) {
  const letters = (name || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z]/g, '');
  if (!letters) return '';
  const table = { B: '1', F: '1', P: '1', V: '1', C: '2', G: '2', J: '2', K: '2', Q: '2', S: '2', X: '2', Z: '2', D: '3', T: '3', L: '4', M: '5', N: '5', R: '6' };
  const result = [letters[0]];
  let prev = table[letters[0]] || '';
  for (let i = 1; i < letters.length && result.length < 4; i++) {
    const ch = letters[i];
    if (ch === 'H' || ch === 'W') continue;
    const c = table[ch] || '';
    if (!c) { prev = ''; continue; }
    if (c !== prev) { result.push(c); prev = c; }
  }
  while (result.length < 4) result.push('0');
  return result.join('');
}
