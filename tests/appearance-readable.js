// Readable wording for layout / padding / size, and the grey "shared with other components" note.
import assert from 'assert';
import { describeComponent, describeShared } from '../site/assets/describe.js';
import { renderDetailBody } from '../site/assets/detail-view.js';
import { buildStorage } from '../scripts/lib/confluence.js';
import { buildEntry } from '../scripts/lib/entry.js';

const text = (tokens) => tokens.map((t) => t.v).join('');
const line = (layer, prop, from, to) => text(describeShared({ layer, prop, from, to }));

// layout: only what changed, in words
assert.equal(line('Text', 'layout', 'HUG/HUG', 'FILL/HUG'), 'Text · Layout: width Hug → Fill');
assert.equal(line('(variant)', 'layout', 'HORIZONTAL MIN/CENTER HUG/HUG', 'HORIZONTAL MIN/MIN FIXED/HUG'),
  'Variant · Layout: width Hug → Fixed, vertical alignment middle → top'.replace('middle → top', 'Middle → Top'));
assert.equal(line('Line', 'layout', 'HORIZONTAL SPACE_BETWEEN/CENTER FILL/HUG', 'HORIZONTAL MIN/MIN FILL/HUG'),
  'Line · Layout: horizontal alignment Space between → Left, vertical alignment Middle → Top');
assert.equal(line('Bar', 'layout', 'HORIZONTAL SPACE_BETWEEN/CENTER FILL/FIXED', 'HORIZONTAL SPACE_BETWEEN/CENTER FILL/HUG'),
  'Bar · Layout: height Fixed → Hug');
// the main axis follows the direction
assert.equal(line('Col', 'layout', 'VERTICAL MIN/CENTER HUG/HUG', 'VERTICAL CENTER/CENTER HUG/HUG'),
  'Col · Layout: vertical alignment Top → Middle');
assert.equal(line('Col', 'layout', 'VERTICAL MIN/MIN HUG/HUG', 'HORIZONTAL MIN/MIN HUG/HUG'),
  'Col · Layout: direction Vertical → Horizontal');
// auto layout switched off
assert.equal(line('Box', 'layout', 'HORIZONTAL MIN/MIN HUG/HUG', 'HUG/HUG'),
  'Box · Layout: direction Horizontal → None, horizontal alignment Left → None, vertical alignment Top → None');

// padding is stored left, right, top, bottom
assert.equal(line('Checkbox', 'padding', '0 0 0 0', '0 0 2 2'), 'Checkbox · Padding: top & bottom 0 → 2');
assert.equal(line('Bar', 'padding', '2 2 6 6', '12 12 9 9'), 'Bar · Padding: left & right 2 → 12, top 6 → 9, bottom 6 → 9'.replace('top 6 → 9, bottom 6 → 9', 'top & bottom 6 → 9'));
assert.equal(line('Item', 'padding', '12 12 0 0', '0 0 0 0'), 'Item · Padding: left & right 12 → 0');
assert.equal(line('Pill', 'padding', '4 4 4 4', '8 8 8 8'), 'Pill · Padding: all sides 4 → 8');
assert.equal(line('Head', 'padding', '14 10 12 12', '10 10 12 12'), 'Head · Padding: left 14 → 10');
assert.equal(line('Head', 'padding', '1 2 3 4', '1 2 3 9'), 'Head · Padding: bottom 4 → 9');
// values that are not plain numbers (bound variables) stay as they were
assert.equal(line('Head', 'padding', 'Spacing / S (4) 0 0 0', '0 0 0 0'), 'Head · Padding: Spacing / S (4) 0 0 0 → 0 0 0 0');

// size
assert.equal(line('Icon', 'size', '16x16', '16x20'), 'Icon · Size: 16 × 16 → 16 × 20');
assert.equal(line('Logo', 'size', '116x19', '79.761x32'), 'Logo · Size: 116 × 19 → 79.761 × 32');
assert.equal(line('X', 'spacing', '0', '24'), 'X · Spacing: 0 → 24', 'spacing is unchanged');

// the changed parts are code chips (Confluence prints them as <code>)
const chips = describeShared({ layer: 'Text', prop: 'layout', from: 'HUG/HUG', to: 'FILL/HUG' }).filter((t) => t.t === 'code').map((t) => t.v);
assert.deepEqual(chips, ['Hug', 'Fill']);

// grey note
const mk = (appearance, extra = {}) => ({
  id: '1', page: 'P', name: 'A', oldName: null, description: null, moved: null, propRenames: [], valueRenames: [], propsAdded: [], propsRemoved: [],
  valuesAdded: [], valuesRemoved: [], defaultsChanged: [], variantsAdded: 0, variantsRemoved: 0, visual: { changed: 1, total: 1 }, appearance, ...extra,
});
const c = mk([{ layer: 'X', prop: 'radius', from: '4', to: '8', variants: 1, total: 1, names: [] }], { appearanceShared: 2 });
const lines = describeComponent(c).lines;
const noteLine = lines.find((l) => l.some((t) => t.t === 'note'));
assert.ok(noteLine, 'the shared remark is a note token');
assert.equal(text(noteLine), '+2 more changes shared with other components (see “Across components”)');
assert.ok(!lines.some((l) => l !== noteLine && l.some((t) => t.t === 'note')), 'no other line is grey');

const meta = { kind: 'library', fileName: 'L', takenAt: '2026-12-19T00:00:00.000Z', branchUrl: 'https://www.figma.com/design/LIB/branch/BR/L', branchKey: 'BR' };
const diff = { summary: { components: {}, styles: {}, variables: {}, pages: {}, namingOnly: false }, pages: { added: [], removed: [], renamed: [] }, styles: { added: [], removed: [], changed: [] }, variables: { added: [], removed: [], changed: [] }, components: { added: [], removed: [], changed: [c] } };
const entry = buildEntry({ diff, library: { meta }, branch: { meta } });
const html = renderDetailBody(entry);
assert.ok(html.includes('<span class="line-note">+2 more changes shared with other components'), 'site: own class');
assert.ok(!html.includes('<span class="line-note"><'), 'escaped');
const cf = buildStorage(entry, {});
assert.ok(cf.includes('<span style="color: rgb(151,160,175);">+2 more changes shared'), 'Confluence: grey span');

console.log('✅ readable appearance checks passed');
