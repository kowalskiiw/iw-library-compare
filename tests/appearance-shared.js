// Changes that appear in several components are listed once ("Across components"). Run with: npm test
import assert from 'assert';
import { shareAppearance, buildEntry } from '../scripts/lib/entry.js';
import { describeComponent, describeShared } from '../site/assets/describe.js';
import { renderDetailBody } from '../site/assets/detail-view.js';
import { buildStorage } from '../scripts/lib/confluence.js';

const line = (layer, prop, from, to, variants = 1, total = 1) => ({ layer, prop, from, to, variants, total, names: [] });
const comp = (id, name, appearance, extra = {}) => ({
  id, page: 'P', name, oldName: null, description: null, moved: null, propRenames: [], valueRenames: [], propsAdded: [], propsRemoved: [],
  valuesAdded: [], valuesRemoved: [], defaultsChanged: [], variantsAdded: 0, variantsRemoved: 0, visual: { changed: 1, total: 1 }, appearance, ...extra,
});
const PAD = ['padding', '0 0 0 0', '0 0 2 2'];
const BLUE = ['fill', 'Blue/600 (#1575CF)', 'Blue/600 (#1072CD)'];
const changed = [
  comp('1', 'Checkbox A', [line('Checkbox', ...PAD), line('Row', 'radius', '4', '8')]),
  comp('2', 'Checkbox B', [line('Checkbox', ...PAD)]),
  comp('3', 'Checkbox C', [line('Wrap › Checkbox', ...PAD), line('Label', ...BLUE)]),       // other path, same leaf
  comp('4', 'Alert', [line('Link', ...BLUE)]),                                                // blue on another layer
  comp('5', 'Badge', [line('(variant)', ...BLUE)]),                                           // blue on yet another
  comp('6', 'Two only', [line('Solo', 'radius', '1', '2')]),
  comp('7', 'Two only b', [line('Solo', 'radius', '1', '2')]),
  comp('8', 'No details', [], { appearanceUnexplained: 1 }),
];
const before = JSON.stringify(changed);
const { changed: out, shared } = shareAppearance(changed);
assert.equal(JSON.stringify(changed), before, 'the input is not modified');

const s = Object.fromEntries(shared.map((x) => [x.prop, x]));
assert.equal(shared.length, 2, 'padding (3 comps) and blue fill (3 comps); the radius seen in two is not shared: ' + JSON.stringify(shared.map((x) => [x.prop, x.components.length])));
assert.deepEqual(s.padding.components.map((c) => c.name), ['Checkbox A', 'Checkbox B', 'Checkbox C']);
assert.equal(s.padding.layer, '… › Checkbox', 'different paths, same last layer name');
assert.equal(s.fill.layer, 'Various layers', 'color changes are the same change on any layer');
assert.equal(s.fill.components.length, 3);

const byId = Object.fromEntries(out.map((c) => [c.id, c]));
assert.deepEqual(byId['1'].appearance.map((a) => a.prop), ['radius'], 'the shared line left the component, its own line stays');
assert.equal(byId['1'].appearanceShared, 1);
assert.deepEqual(byId['2'].appearance, []);
assert.equal(byId['3'].appearanceShared, 2);
assert.equal(byId['6'].appearance.length, 1, 'below the threshold nothing moves');
assert.equal(byId['6'].appearanceShared, undefined);
assert.equal(byId['8'], changed[7], 'untouched components are the same objects');

// wording
const flat = (c) => describeComponent(c).lines.map((l) => l.map((t) => t.v).join(''));
assert.deepEqual(flat(byId['2']), ['Appearance changed', '1 more change shared with other components (see “Across components”)'], flat(byId['2']).join(' | '));
assert.ok(flat(byId['1']).includes('+1 more change shared with other components (see “Across components”)'), flat(byId['1']).join(' | '));
assert.equal(describeShared(s.padding).map((t) => t.v).join(''), '… › Checkbox · Padding: top & bottom 0 → 2');
assert.equal(describeShared(s.fill).map((t) => t.v).join(''), 'Various layers · Fill: Blue/600 (#1575CF) → Blue/600 (#1072CD)');
assert.deepEqual(flat(byId['8']).slice(1), ['Details not captured for this change (1 variant)'], 'unexplained wording unchanged when nothing is shared');
const mixed = comp('9', 'Mixed', [], { appearanceShared: 2, appearanceUnexplained: 1 });
assert.ok(flat(mixed).includes('Other appearance changes not captured in detail: 1 variant'), 'shared lines count as explained: ' + flat(mixed).join(' | '));

// entry, site and Confluence
const diff = { summary: { components: {}, styles: {}, variables: {}, pages: {}, namingOnly: false }, pages: { added: [], removed: [], renamed: [] }, styles: { added: [], removed: [], changed: [] }, variables: { added: [], removed: [], changed: [] }, components: { added: [], removed: [], changed } };
const meta = { kind: 'library', fileName: 'L', takenAt: '2026-12-19T00:00:00.000Z' };
const entry = buildEntry({ diff, library: { meta }, branch: { meta: { ...meta, kind: 'branch', branchUrl: 'https://www.figma.com/design/LIB/branch/BR/L', branchKey: 'BR' } } });
assert.equal(entry.sharedAppearance.length, 2);
assert.equal(diff.components.changed[0].appearance.length, 2, 'the diff itself keeps all lines');
const html = renderDetailBody(entry);
assert.ok(html.includes('Across components') && html.includes('3 components'), 'site block');
assert.ok(html.includes('Various layers'), 'site line');
assert.ok(!html.includes('<script'), 'escaped');
const cf = buildStorage(entry, {});
assert.ok(cf.includes('Across components (2)') && cf.includes('ac:name="expand"') && cf.includes('3 components'), 'Confluence block');
// the entry without anything shared has no such block
const plain = buildEntry({ diff: { ...diff, components: { added: [], removed: [], changed: [changed[0], changed[5]] } }, library: { meta }, branch: { meta } });
assert.equal(plain.sharedAppearance, undefined);
assert.ok(!renderDetailBody(plain).includes('Across components'));

console.log('✅ shared appearance checks passed');
