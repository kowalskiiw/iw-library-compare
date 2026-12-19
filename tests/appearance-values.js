// Style values that changed under the same style id, and swapped graphics. Run with: npm test
import assert from 'assert';
import { compareSnapshots } from '../scripts/lib/diff.js';
import { describeComponent } from '../site/assets/describe.js';
import { buildStorage } from '../scripts/lib/confluence.js';
import { buildEntry } from '../scripts/lib/entry.js';

const newSnap = (kind) => ({
  schema: 2, meta: { kind, fileName: 'f', takenAt: '2026-12-18T10:00:00.000Z', branchUrl: 'https://www.figma.com/design/LIB/branch/BR/Lib', branchKey: 'BR' },
  pages: {}, styles: {}, variables: {}, components: {}, strings: [''],
});
const intern = (snap, s) => { const i = snap.strings.indexOf(s || ''); return i === -1 ? snap.strings.push(s) - 1 : i; };
const rec = (snap, id, parent, o = {}) => {
  const f = (v) => intern(snap, v || '');
  return [id, parent, f(o.name), f(o.type || 'FRAME'), f(o.fill), f(o.stroke), f(o.radius), f(o.effect), f(o.layout), f(o.spacing), f(o.padding), f(o.size || '100x40'), f(o.text), f(o.content), f(o.misc)];
};
const comp = (name, vs) => ({ n: name, d: '', pg: 'P', k: 'set', p: { Device: { t: 'VARIANT', dv: 'Desktop', o: ['Desktop', 'Mobile'] } }, vs });

const lib = newSnap('library');
const br = newSnap('branch');

// 1) same style id, new hex (the blue style was edited) — plus a style that was only renamed
lib.styles['S:blue,'] = { t: 'paint', n: 'Accent/Blue/500', d: '', v: '#2194FF' };
br.styles['S:blue,'] = { t: 'paint', n: 'Accent/Blue/500', d: '', v: '#1575CF' };
lib.styles['S:grey,'] = { t: 'paint', n: 'Grey/Old', d: '', v: '#636363' };
br.styles['S:grey,'] = { t: 'paint', n: 'Grey/New', d: '', v: '#636363' };
const acc = (snap, fill) => [['1:10', 'Device=Desktop', fill === 'new' ? 'n1' : 'o1', [rec(snap, 'a:0', -1, { type: 'COMPONENT' }), rec(snap, 'a:1', 0, { name: 'Header', fill: 's=S:blue,', stroke: 's=S:grey,;w=1' })]],
  ['1:20', 'Device=Mobile', fill === 'new' ? 'n2' : 'o2', [rec(snap, 'b:0', -1, { type: 'COMPONENT' }), rec(snap, 'b:1', 0, { name: 'Header', fill: 's=S:blue,', stroke: 's=S:grey,;w=1' })]]];
lib.components['1:1'] = comp('Accordions', acc(lib, 'old'));
br.components['1:1'] = comp('Accordions', acc(br, 'new'));

// 2) swapped SVG inside an otherwise unchanged logo component
const logo = (snap, vec, kids) => [['2:10', 'Device=Desktop', vec === 'a' ? 'old' : 'new', [
  rec(snap, 'l:0', -1, { type: 'COMPONENT' }),
  ...(vec === 'a'
    ? [rec(snap, 'l:1', 0, { name: 'Logo', type: 'GROUP' }), rec(snap, 'l:2', 1, { name: 'Vector', type: 'VECTOR', fill: '#FFFFFF' }), rec(snap, 'l:3', 1, { name: 'Vector 2', type: 'VECTOR', fill: '#FFFFFF' })]
    : [rec(snap, 'l:9', 0, { name: 'Logo new', type: 'FRAME' }), rec(snap, 'l:10', 4, { name: 'Vector', type: 'VECTOR', fill: '#FFFFFF' })]),
]]];
lib.components['2:1'] = comp('Provider Logo', logo(lib, 'a'));
br.components['2:1'] = comp('Provider Logo', logo(br, 'b'));
// the group of the new variant must be the child of the root (index 0) → fix parent index of the vector (index 1)
br.components['2:1'].vs[0][3][2][1] = 1;

// 3) a removed TEXT layer is not a "graphic"
lib.components['3:1'] = comp('Label', [['3:10', 'Device=Desktop', 'o', [rec(lib, 't:0', -1, { type: 'COMPONENT' }), rec(lib, 't:1', 0, { name: 'Text', type: 'TEXT' })]]]);
br.components['3:1'] = comp('Label', [['3:10', 'Device=Desktop', 'n', [rec(br, 't:0', -1, { type: 'COMPONENT' }), rec(br, 't:2', 0, { name: 'Icon', type: 'VECTOR' })]]]);

// 4) padding / alignment / sizing (checkboxes)
const chk = (snap, h) => [['4:10', 'Device=Desktop', h, [rec(snap, 'c:0', -1, { type: 'COMPONENT' }),
  rec(snap, 'c:1', 0, { name: 'Row', layout: h === 'o' ? 'HORIZONTAL;align=CENTER' : 'HORIZONTAL;align=MIN', padding: h === 'o' ? '0 0 0 0' : '4 0 4 0' }),
  rec(snap, 'c:2', 1, { name: 'Label', type: 'TEXT', size: h === 'o' ? 'hug' : 'fill' })]]];
lib.components['4:1'] = comp('Checkboxes', chk(lib, 'o'));
br.components['4:1'] = comp('Checkboxes', chk(br, 'n'));

const diff = compareSnapshots(lib, br);
const by = Object.fromEntries(diff.components.changed.map((c) => [c.name, c]));
const flat = (c) => describeComponent(c).lines.map((l) => l.map((t) => t.v).join(''));

// 1
const a = by.Accordions.appearance;
assert.equal(a.length, 1, 'only the fill; the renamed grey style is not a change: ' + JSON.stringify(a));
assert.deepEqual([a[0].layer, a[0].prop, a[0].from, a[0].to, a[0].variants, a[0].total], ['Header', 'fill', 'Accent/Blue/500 (#2194FF)', 'Accent/Blue/500 (#1575CF)', 2, 2]);
assert.ok(flat(by.Accordions).includes('Header · Fill: Accent/Blue/500 (#2194FF) → Accent/Blue/500 (#1575CF) · 2 of 2 variants (Desktop, Mobile)'), flat(by.Accordions).join(' | '));

// 2
const g = by['Provider Logo'].appearance;
assert.equal(g.length, 1, JSON.stringify(g));
assert.equal(g[0].prop, 'graphic');
assert.deepEqual([g[0].layer, g[0].from, g[0].to], ['(variant)', 'Logo', 'Logo new']);
assert.ok(flat(by['Provider Logo']).some((l) => /^Variant · Graphic replaced: Logo → Logo new/.test(l)), flat(by['Provider Logo']).join(' | '));

// 3
const t = by.Label.appearance.map((x) => x.prop).sort();
assert.deepEqual(t, ['layer-added', 'layer-removed'], 'text removed + icon added stay two separate lines');

// 4
const c = by.Checkboxes.appearance.map((x) => x.prop).sort();
assert.deepEqual(c, ['layout', 'padding'], 'the size of the label follows from the row layout/padding, so no size line: ' + c.join());


// ── follow-on sizes, instance names, equal graphic names ─────────────────────
const l2 = newSnap('library'); const b2 = newSnap('branch');
// 5) a lone size change (nothing around it explains it) stays; a parent that follows its child goes
const mk = (snap, h, o) => [['5:10', 'Device=Desktop', h, [
  rec(snap, 'p:0', -1, { type: 'COMPONENT', size: o.root }),
  rec(snap, 'p:1', 0, { name: 'Wrap', size: o.wrap }),
  rec(snap, 'p:2', 1, { name: 'Icon', type: 'FRAME', size: o.icon }),
  rec(snap, 'p:3', 0, { name: 'Other', size: o.other }),
]]];
l2.components['5:1'] = comp('Sizes', mk(l2, 'o', { root: '100x40', wrap: '100x20', icon: '20x20', other: '50x10' }));
b2.components['5:1'] = comp('Sizes', mk(b2, 'n', { root: '100x40', wrap: '100x24', icon: '24x24', other: '50x10' }));
// 6) instances: main component is a VARIANT of a set; another is a set; one is not in the file at all
for (const sn of [l2, b2]) {
  sn.components['6:1'] = { n: 'Logo set', d: '', pg: 'P', k: 'set', p: {}, vs: [['6:11', 'Size=S', 'x', []], ['6:12', 'Size=L', 'y', []]] };
}
const inst = (snap, h, c1, c2) => [['7:10', 'Device=Desktop', h, [
  rec(snap, 'i:0', -1, { type: 'COMPONENT' }),
  rec(snap, 'i:1', 0, { name: 'Brand', type: 'INSTANCE', misc: `c=${c1}` }),
  rec(snap, 'i:2', 0, { name: 'Partner badge', type: 'INSTANCE', misc: `c=${c2}` }),
]]];
l2.components['7:1'] = comp('Instances', inst(l2, 'o', '6:11', '99:1'));
b2.components['7:1'] = comp('Instances', inst(b2, 'n', '6:12', '99:2'));
// 7) swapped graphic with equal layer names
const gg = (snap, h, ids) => [['8:10', 'Device=Desktop', h, [
  rec(snap, 'g:0', -1, { type: 'COMPONENT' }),
  rec(snap, `g:${ids}`, 0, { name: 'Vector', type: 'VECTOR' }),
]]];
l2.components['8:1'] = comp('Same name', gg(l2, 'o', 1));
b2.components['8:1'] = comp('Same name', gg(b2, 'n', 2));

const diff2 = compareSnapshots(l2, b2);
const by2 = Object.fromEntries(diff2.components.changed.map((x) => [x.name, x]));
const sizeLayers = by2.Sizes.appearance.filter((x) => x.prop === 'size').map((x) => x.layer);
assert.deepEqual(sizeLayers, ['Wrap › Icon'], 'the icon grew on its own; its parent just follows, root and Other did not change: ' + sizeLayers.join());
const ins = by2.Instances.appearance;
const brand = ins.find((x) => x.layer === 'Brand' || x.layer.endsWith('Brand'));
const instLines = ins.filter((x) => x.prop === 'instance');
assert.ok(instLines.some((x) => x.from === 'Logo set (S)' && x.to === 'Logo set (L)'), 'variant switch inside the same set names the variants: ' + JSON.stringify(instLines));
assert.ok(instLines.some((x) => x.from === 'Partner badge' && x.to === 'Partner badge'), 'unknown components fall back to the layer name, never "(component)": ' + JSON.stringify(instLines));
assert.ok(!JSON.stringify(ins).includes('(component)'));
const gl = by2['Same name'].appearance;
assert.equal(gl.length, 1);
assert.deepEqual([gl[0].prop, gl[0].from, gl[0].to], ['graphic', '', '']);
const gtext = describeComponent(by2['Same name']).lines.map((l) => l.map((t) => t.v).join(''));
assert.ok(gtext.includes('Variant · Graphic replaced'), gtext.join(' | '));

// Confluence uses the same wording
const entry = buildEntry({ diff, library: lib, branch: br });
const cf = buildStorage(entry, {});
assert.ok(cf.includes('Graphic replaced') && cf.includes('#1575CF'), 'Confluence has the new lines');

console.log('✅ appearance values / graphic checks passed');
