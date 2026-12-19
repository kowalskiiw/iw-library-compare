// "What changed?" — the layer-level appearance details (snapshot schema 2). Run with: npm test
import assert from 'assert';
import { compareSnapshots } from '../scripts/lib/diff.js';
import { buildEntry } from '../scripts/lib/entry.js';
import { buildStorage } from '../scripts/lib/confluence.js';
import { describeComponent } from '../site/assets/describe.js';
import { renderDetailBody } from '../site/assets/detail-view.js';

// ── tiny snapshot builder ───────────────────────────────────────────────────
const newSnap = (kind) => ({
  schema: 2, meta: { kind, fileName: kind === 'library' ? 'IW Design Library' : 'Branch', takenAt: '2026-11-28T10:00:00.000Z', branchUrl: 'https://www.figma.com/design/LIB/branch/BR/Lib', branchKey: 'BR' },
  pages: {}, styles: {}, variables: {}, components: {}, strings: [''],
});
const intern = (snap, s) => { const i = snap.strings.indexOf(s || ''); return i === -1 ? snap.strings.push(s) - 1 : i; };
const rec = (snap, id, parent, o = {}) => {
  const f = (v) => intern(snap, v || '');
  return [id, parent, f(o.name), f(o.type || 'FRAME'), f(o.fill), f(o.stroke), f(o.radius), f(o.effect), f(o.layout), f(o.spacing), f(o.padding), f(o.size || '100x40'), f(o.text), f(o.content), f(o.misc)];
};
// a variant: root + container + label (+ optional extra layers)
const variantNodes = (snap, v, o = {}) => [
  rec(snap, `${v}:0`, -1, { name: '', type: 'COMPONENT' }),
  rec(snap, `${v}:1`, 0, { name: 'Container', fill: o.fill, stroke: o.stroke, radius: o.radius ?? '8' }),
  rec(snap, `${v}:2`, 1, { name: 'Label', type: 'TEXT', content: o.content ?? 'Hello', text: 's=S:body,' }),
  ...(o.badge ? [rec(snap, `${v}:3`, 1, { name: 'Badge', type: 'ELLIPSE', fill: '#FF0000' })] : []),
  ...(o.instance ? [rec(snap, `${v}:4`, 1, { name: '', type: 'INSTANCE', misc: `c=${o.instance}` })] : []),
];

const lib = newSnap('library');
const br = newSnap('branch');
for (const s of [lib, br]) s.styles['S:body,'] = { t: 'text', n: 'Body/M', d: '', v: 'Inter Regular · 16px' };
lib.styles['S:o600old,'] = { t: 'paint', n: 'Accent Light Mode/Orange/600', d: '', v: '#E17F00' };
lib.styles['S:o650,'] = { t: 'paint', n: 'Accent Light Mode/Orange/650', d: '', v: '#D26B00' };
br.styles['S:o650,'] = { t: 'paint', n: 'Accent Light Mode/Orange/600', d: '', v: '#D26B00' };  // renamed 650 → 600; the old 600 is gone
lib.styles['S:g500,'] = { t: 'paint', n: 'Neutral/Grey/Medium/500', d: '', v: '#636363' };
br.styles['S:g500,'] = { t: 'paint', n: 'Neutral/Grey/500', d: '', v: '#636363' };                // only renamed
lib.components['9:1'] = { n: 'Primary Buttons', d: '', pg: 'Buttons', k: 'set', p: {}, vs: [] };
br.components['9:1'] = { n: 'Primary Button', d: '', pg: 'Buttons', k: 'set', p: {}, vs: [] };      // renamed → instances mirror it
lib.components['9:2'] = { n: 'Chip', d: '', pg: 'Buttons', k: 'set', p: {}, vs: [] };
br.components['9:2'] = { n: 'Chip', d: '', pg: 'Buttons', k: 'set', p: {}, vs: [] };

const VARIANTS = [
  ['10', 'Device=Desktop, Status=Default'], ['20', 'Device=Desktop, Status=Hover'],
  ['30', 'Device=Mobile, Status=Default'], ['40', 'Device=Mobile, Status=Hover'], ['50', 'Device=Desktop, Status=Open'],
];
const comp = (name, vs) => ({ n: name, d: '', pg: 'Accordions', k: 'set', p: { Device: { t: 'VARIANT', dv: 'Desktop', o: ['Desktop', 'Mobile'] } }, vs });

// 1) Filter: four closed states changed in several ways, the open state is untouched
lib.components['1:1'] = comp('Filter', VARIANTS.map(([v, n]) => [`${v}:0`, n, `h-${v}`, variantNodes(lib, v, {
  fill: 's=S:o600old,', stroke: 's=S:g500,;w=1', instance: '9:1',
})]));
br.components['1:1'] = comp('Filter', VARIANTS.map(([v, n]) => {
  const closed = v !== '50';
  return [`${v}:0`, n, closed ? `b-${v}` : `h-${v}`, variantNodes(br, v, {
    fill: closed ? 's=S:o650,' : 's=S:o600old,',          // closed states: rebound to the (renamed) 650 style
    stroke: 's=S:g500,;w=1',                                // same style id, style only renamed → NOT a change
    radius: closed ? '12' : '8',                            // all closed states
    content: v === '10' ? 'Hi' : 'Hello',                   // only the first variant
    badge: v === '20' || v === '40',                        // two variants get a new layer
    instance: v === '30' ? '9:2' : '9:1',                   // one variant swaps its instance
  })];
}));
// the open state in the branch must really equal the library version
br.components['1:1'].vs[4][3] = variantNodes(br, '50', { fill: 's=S:o600old,', stroke: 's=S:g500,;w=1', instance: '9:1' });
br.styles['S:o600old,'] = lib.styles['S:o600old,'];  // (kept in the branch so the open state still resolves)

// 2) hash differs but the details do not → "not captured in detail"
lib.components['2:1'] = comp('Mystery', [['2:10', 'Device=Desktop', 'old', variantNodes(lib, '210')]]);
br.components['2:1'] = comp('Mystery', [['2:10', 'Device=Desktop', 'new', variantNodes(br, '210')]]);

// 2b) one variant explained, one not → "Other appearance changes …"
lib.components['6:1'] = comp('Partly', [
  ['6:10', 'Device=Desktop', 'o1', variantNodes(lib, '610', { fill: '#FFFFFF' })],
  ['6:20', 'Device=Mobile', 'o2', variantNodes(lib, '620', { fill: '#FFFFFF' })],
]);
br.components['6:1'] = comp('Partly', [
  ['6:10', 'Device=Desktop', 'n1', variantNodes(br, '610', { fill: '#000000' })],
  ['6:20', 'Device=Mobile', 'n2', variantNodes(br, '620', { fill: '#FFFFFF' })],   // fingerprint says changed, layers say no
]);

// 3) layer ids don't line up at all → no noise
lib.components['3:1'] = comp('Reshuffled', [['3:10', 'Device=Desktop', 'old', variantNodes(lib, '310')]]);
br.components['3:1'] = comp('Reshuffled', [['3:10', 'Device=Desktop', 'new', variantNodes(br, '399', { fill: '#000000' })]]);

// 4) many changes → capped
const manyNodes = (snap, fill) => [rec(snap, 'm:0', -1, { type: 'COMPONENT' }), ...Array.from({ length: 50 }, (_, i) => rec(snap, `m:${i + 1}`, 0, { name: `Layer ${String(i).padStart(2, '0')}`, fill }))];
lib.components['4:1'] = comp('Many', [['4:10', 'Device=Desktop', 'old', manyNodes(lib, '#FFFFFF')]]);
br.components['4:1'] = comp('Many', [['4:10', 'Device=Desktop', 'new', manyNodes(br, '#000000')]]);

// 5) standalone component
lib.components['5:1'] = { n: '.Divider', d: '', pg: 'Helpers', k: 'component', p: {}, vs: [], vh: 'a', nd: [rec(lib, 'd:0', -1, { type: 'COMPONENT', fill: '#FFFFFF' })] };
br.components['5:1'] = { n: '.Divider', d: '', pg: 'Helpers', k: 'component', p: {}, vs: [], vh: 'b', nd: [rec(br, 'd:0', -1, { type: 'COMPONENT', fill: '#000000' })] };

const diff = compareSnapshots(lib, br);
const byName = Object.fromEntries(diff.components.changed.map((c) => [c.name, c]));

// ── 1) Filter ────────────────────────────────────────────────────────────────
const f = byName.Filter;
assert.deepEqual(f.visual, { changed: 4, total: 5 }, 'fingerprint: 4 of 5 variants changed (unchanged by this feature)');
assert.ok(Array.isArray(f.appearance) && f.appearance.length > 0, 'details are present');
const line = (layer, prop) => f.appearance.find((a) => a.layer === layer && a.prop === prop);

const fill = line('Container', 'fill');
assert.equal(fill.variants, 4, 'the rebinding is one line for 4 variants, not four lines');
assert.equal(fill.total, 5);
assert.equal(fill.from, 'Accent Light Mode/Orange/600 (#E17F00)', 'old style with its color (read from the LIBRARY table)');
assert.equal(fill.to, 'Accent Light Mode/Orange/600 (#D26B00)', 'new style with its color (read from the BRANCH table)');
assert.deepEqual(fill.names.slice().sort(), ['Desktop · Default', 'Desktop · Hover', 'Mobile · Default', 'Mobile · Hover']);

assert.equal(line('Container', 'radius').from, '8');
assert.equal(line('Container', 'radius').to, '12');
assert.equal(line('Container', 'radius').variants, 4);
const text = line('Container › Label', 'content');
assert.equal(text.variants, 1, 'a change in one variant only');
assert.deepEqual(text.names, ['Desktop · Default']);
assert.equal(text.from, '“Hello”');
assert.equal(text.to, '“Hi”');
const added = f.appearance.find((a) => a.prop === 'layer-added');
assert.equal(added.layer, 'Container › Badge');
assert.equal(added.variants, 2);
assert.equal(added.to, 'ellipse');
const swap = f.appearance.find((a) => a.prop === 'instance');
assert.equal(swap.layer, 'Container › ↳ Chip', 'instance layers are named after the component they point to');
assert.equal(swap.from, 'Primary Buttons', 'the OLD side is read from the library snapshot, where the component still has its old name');
assert.equal(swap.to, 'Chip');
assert.equal(swap.variants, 1);

// what must NOT show up
assert.ok(!f.appearance.some((a) => a.prop === 'stroke'), 'a style that was only renamed (same id) is not a change of the layers using it');
assert.ok(!f.appearance.some((a) => a.layer.includes('Primary Button') && a.prop === 'name'), 'a renamed component does not show up as renamed instance layers');
assert.ok(!f.appearance.some((a) => a.names && a.names.includes('Desktop · Open')), 'the untouched open state is never listed');
assert.deepEqual(f.appearanceVariants.slice().sort(), ['Device=Desktop, Status=Default', 'Device=Desktop, Status=Hover', 'Device=Mobile, Status=Default', 'Device=Mobile, Status=Hover']);
assert.ok(f.appearance[0].variants >= f.appearance[f.appearance.length - 1].variants, 'most widespread changes first');

// ── 2) not captured in detail / 3) no noise ──────────────────────────────────
assert.deepEqual(byName.Mystery.appearance, [], 'no detail differences');
assert.equal(byName.Mystery.appearanceUnexplained, 1);
assert.deepEqual(byName.Reshuffled.appearance, [], 'layers that cannot be matched produce no lines');
assert.equal(byName.Reshuffled.appearanceUnexplained, 1);

// ── 4) capped ────────────────────────────────────────────────────────────────
assert.equal(byName.Many.appearance.length, 40, 'at most 40 lines are kept per component');
assert.equal(byName.Many.appearanceMore, 10, 'and the rest is counted');

// ── 5) standalone ────────────────────────────────────────────────────────────
const d = byName['.Divider'];
assert.equal(d.appearance.length, 1);
assert.deepEqual([d.appearance[0].layer, d.appearance[0].prop, d.appearance[0].from, d.appearance[0].to], ['(variant)', 'fill', '#FFFFFF', '#000000']);
assert.equal(d.appearance[0].total, 1);

// ── rendering (shared by the site and Confluence) ────────────────────────────
const flat = (c) => describeComponent(c).lines.map((l) => l.map((t) => t.v).join(''));
const fl = flat(f);
assert.ok(fl[0].startsWith('Appearance changed in 4 of 5 variants'), 'the meter line stays first');
assert.ok(fl.includes('Container · Fill: Accent Light Mode/Orange/600 (#E17F00) → Accent Light Mode/Orange/600 (#D26B00) · 4 of 5 variants'), 'the headline example: ' + fl.join(' | '));
assert.ok(fl.some((l) => /^Container › Label · Text: “Hello” → “Hi” · 1 of 5 variants \(Desktop · Default\)$/.test(l)), 'few variants: names are inline');
assert.ok(fl.some((l) => /^Layer added: Container › Badge \(ellipse\) · 2 of 5 variants \(Desktop · Hover, Mobile · Hover\)$/.test(l)), 'two variants: names inline');
const countTokens = describeComponent(f).lines.flat().filter((t) => t.t === 'count');
const big = countTokens.find((t) => /4 of 5/.test(t.v));
assert.equal(big.names.length, 4, 'four variants: names go into the tooltip');
assert.ok(!/\(Desktop/.test(big.v), 'and are not repeated inline');
assert.deepEqual(flat(d).filter((l) => /Variant · Fill/.test(l)), ['Variant · Fill: #FFFFFF → #000000'], 'standalone: no variant count');
const many = flat(byName.Many);
assert.equal(many.filter((l) => /Layer \d\d · Fill/.test(l)).length, 8, 'only 8 lines are shown …');
assert.ok(many.includes('+42 more appearance changes'), '… plus how many are left: ' + many[many.length - 1]);
assert.deepEqual(flat(byName.Mystery).slice(1), ['Details not captured for this change (1 variant)'], 'nothing explained: say so');
const part = flat(byName.Partly);
assert.ok(part.some((l) => /^Container · Fill: #FFFFFF → #000000 · 1 of 2 variants \(Desktop\)$/.test(l)), 'the explained part: ' + part.join(' | '));
assert.equal(part[part.length - 1], 'Other appearance changes not captured in detail: 1 variant', 'partly explained: "Other …"');
assert.equal(byName.Partly.appearanceUnexplained, 1);

const entry = buildEntry({ diff, library: lib, branch: br });
const html = renderDetailBody(entry);
assert.ok(/class="vcount" title="Desktop · Default\nDesktop · Hover\nMobile · Default\nMobile · Hover"/.test(html), 'tooltip lists the variants on the site');
assert.ok(html.includes('class="swatch"') && html.includes('rgba(225,127,0,1)') && html.includes('rgba(210,107,0,1)'), 'both colors get a swatch');
const confluence = buildStorage(entry, {});
assert.ok(confluence.includes('Container · Fill: ') && confluence.includes('4 of 5 variants') && !confluence.includes('vcount'), 'Confluence has the same lines as plain text');
assert.ok(JSON.stringify(entry).length < 400 * 1024, 'the entry stays small: ' + Math.round(JSON.stringify(entry).length / 1024) + ' KB');

// ── old snapshots (schema 1) still work: just the meter, no lines ────────────
const oldLib = JSON.parse(JSON.stringify(lib));
delete oldLib.strings;
for (const c of Object.values(oldLib.components)) { (c.vs || []).forEach((v) => { v.length = 3; }); delete c.nd; }
const mixed = compareSnapshots(oldLib, br);
const mf = mixed.components.changed.find((c) => c.name === 'Filter');
assert.deepEqual(mf.visual, { changed: 4, total: 5 }, 'schema 1 library: the fingerprint comparison still works');
assert.equal(mf.appearance, undefined, 'but no details are invented');
assert.equal(flat(mf).length, 1, 'only the meter line');
const oldBoth = JSON.parse(JSON.stringify(br)); delete oldBoth.strings;
for (const c of Object.values(oldBoth.components)) { (c.vs || []).forEach((v) => { v.length = 3; }); delete c.nd; }
assert.equal(compareSnapshots(oldLib, oldBoth).components.changed.find((c) => c.name === 'Filter').appearance, undefined, 'schema 1 on both sides');

// merged-status logic must not be slowed down or confused by the details
const { evaluateStatus } = await import('../scripts/lib/status.js');
const st = evaluateStatus(entry, br, br);
assert.equal(st.done, st.total, 'a library equal to the branch counts as merged');

console.log('✅ appearance checks passed');
