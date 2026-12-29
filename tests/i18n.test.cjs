const { test } = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const { en, pt, pick } = require('../i18n.js');
test('picks the first supported browser language', () => {
  for (const [l, want] of [[['pt-PT', 'en'], 'pt'], [['pt-BR'], 'pt'], [['en-GB', 'pt'], 'en'], [['fr-FR', 'pt-PT', 'en'], 'pt'], [['de'], 'en'], [[], 'en']]) assert.equal(pick(l), want);
});
test('both languages have the same keys, and the page only uses existing ones', () => {
  const shape = o => Object.keys(o).sort().map(k => typeof o[k] === 'object' ? [k, shape(o[k])] : [k, typeof o[k]]);
  assert.deepEqual(shape(en), shape(pt));
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  for (const [, k] of html.matchAll(/data-(?:t|label)="(\w+)"/g)) assert.equal(typeof en[k], 'string', k);
});
