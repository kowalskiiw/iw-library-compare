// Loads plugin/code.js in a sandbox with a fake `figma` and runs its pure parts on mock layers.
// Run with: npm test
import { readFileSync } from 'fs';
import vm from 'vm';
import assert from 'assert';

const MIXED = Symbol('figma.mixed');
const sandbox = {
  __html__: '', module: { exports: {} }, console,
  figma: { mixed: MIXED, showUI() {}, ui: { postMessage() {}, onmessage: null }, clientStorage: {}, root: { children: [] } },
};
vm.runInNewContext(readFileSync('plugin/code.js', 'utf8'), sandbox);
const P = sandbox.module.exports;
assert.ok(P && typeof P.captureVisual === 'function', 'plugin exposes its test hook');

let nextId = 1;
const node = (type, props = {}) => ({
  id: `1:${nextId++}`, type, name: type.toLowerCase(), width: 100, height: 40, opacity: 1, visible: true, ...props,
});
const solid = (r, g, b, extra = {}) => ({ type: 'SOLID', visible: true, opacity: 1, color: { r, g, b }, ...extra });

async function capture(root) {
  P.resetStrings();
  P.MAIN_CACHE.clear();
  const cap = await P.captureVisual(root);
  const S = P.getStrings();
  const rec = (r) => ({
    id: r[0], parent: r[1], name: S[r[2]], type: S[r[3]], fill: S[r[4]], stroke: S[r[5]], radius: S[r[6]], effect: S[r[7]],
    layout: S[r[8]], spacing: S[r[9]], padding: S[r[10]], size: S[r[11]], text: S[r[12]], content: S[r[13]], misc: S[r[14]],
  });
  return { ...cap, S, recs: cap.nodes.map(rec) };
}

// ── a variant with a frame, a label and an instance ─────────────────────────
const label = node('TEXT', {
  name: 'Label', characters: 'Hello', textStyleId: 'S:text-1,', fontName: { family: 'Inter', style: 'Regular' }, fontSize: 14,
  lineHeight: { unit: 'AUTO' }, letterSpacing: { unit: 'PERCENT', value: 0 }, fills: [solid(0, 0, 0)], fillStyleId: MIXED,
  boundVariables: { fontSize: { id: 'VariableID:7:1' } },
});
const inner = node('INSTANCE', { name: 'Primary Buttons', getMainComponentAsync: async () => ({ id: '9:9' }), children: [node('RECTANGLE')] });
const frame = node('FRAME', {
  name: 'Container', fills: [solid(1, 0.5, 0)], fillStyleId: 'S:fill-1,', strokes: [solid(0, 0, 0)], strokeStyleId: '', strokeWeight: 2,
  cornerRadius: 8, effects: [], effectStyleId: 'S:fx-1,', layoutMode: 'HORIZONTAL', primaryAxisAlignItems: 'CENTER', counterAxisAlignItems: 'CENTER',
  layoutSizingHorizontal: 'HUG', layoutSizingVertical: 'FIXED', itemSpacing: 8, paddingLeft: 12, paddingRight: 12, paddingTop: 6, paddingBottom: 6,
  boundVariables: { itemSpacing: { id: 'VariableID:3:3' }, paddingLeft: { id: 'VariableID:4:4' } }, children: [label, inner],
});
const variant = node('COMPONENT', { name: 'State=Default', fills: [], strokes: [], cornerRadius: 0, effects: [], layoutMode: 'NONE', children: [frame] });

const a = await capture(variant);
assert.equal(a.recs.length, 4, 'variant root + frame + label + instance (instance children are not entered)');
assert.deepEqual(a.recs.map((r) => r.parent), [-1, 0, 1, 1], 'parents come before children');
assert.equal(a.S[0], '', 'string index 0 is the empty string');
assert.ok(a.nodes.every((r) => r.length === 15), 'fixed record length');

const [root, fr, lb, ins] = a.recs;
assert.equal(root.name, '', 'component names are never stored (renames are not appearance changes)');
assert.equal(fr.name, 'Container');
assert.equal(fr.fill, 's=S:fill-1,', 'a fill style is stored as an id, not as a name');
assert.equal(fr.stroke, '#000000;w=2', 'unbound stroke: color + weight');
assert.equal(fr.radius, '8');
assert.equal(fr.effect, 's=S:fx-1,');
assert.equal(fr.layout, 'HORIZONTAL CENTER/CENTER HUG/FIXED');
assert.equal(fr.spacing, 'v=VariableID:3:3', 'bound spacing is stored as a variable id');
assert.equal(fr.padding, 'v=VariableID:4:4 12 6 6', 'padding: bound left, plain others');
assert.equal(fr.size, '100x40');

assert.equal(lb.name, 'Label');
assert.equal(lb.fill, '#000000', 'mixed fill style falls through to the paints');
assert.equal(lb.text, 's=S:text-1,');
assert.equal(lb.content, 'Hello');
assert.equal(lb.misc, 'b:fontSize=VariableID:7:1', 'other variable bindings go to misc');

assert.equal(ins.name, '', 'instance layer names are not stored (they mirror the component name)');
assert.equal(ins.type, 'INSTANCE');
assert.equal(ins.misc, 'c=9:9', 'an instance remembers which component it points to');
assert.equal(ins.fill + ins.stroke + ins.radius + ins.layout, '', 'nothing but size and misc for instances');

// ── fingerprint stays compatible with schema 1 behaviour ────────────────────
const again = await capture(variant);
assert.equal(again.hash, a.hash, 'same layers → same fingerprint');
inner.name = 'Primary Button (renamed)';
assert.equal((await capture(variant)).hash, a.hash, 'an instance name change does not change the fingerprint');
frame.fills = [solid(0, 0, 1)];
frame.fillStyleId = 'S:fill-2,';
const changed = await capture(variant);
assert.notEqual(changed.hash, a.hash, 'a different fill style changes the fingerprint');
assert.equal(changed.recs[1].fill, 's=S:fill-2,');

// ── special values ──────────────────────────────────────────────────────────
const odd = node('FRAME', {
  name: 'Odd', fills: MIXED, fillStyleId: MIXED, strokes: [], effects: [{ type: 'DROP_SHADOW', visible: true, radius: 4, offset: { x: 0, y: 2 }, color: { r: 0, g: 0, b: 0, a: 0.25 } }],
  effectStyleId: '', cornerRadius: MIXED, topLeftRadius: 4, topRightRadius: 4, bottomRightRadius: 0, bottomLeftRadius: 0,
  layoutMode: 'NONE', opacity: 0.5, visible: false,
});
const o = (await capture(odd)).recs[0];
assert.equal(o.fill, 'mixed', 'mixed fills');
assert.equal(o.radius, '4,4,0,0', 'mixed corner radii become the four values');
assert.equal(o.effect, 'drop shadow 4 @0,2 #000000@0.25');
assert.equal(o.misc, 'opacity=0.5;hidden=1');
assert.equal(o.stroke, '', 'no strokes → empty');
assert.equal(o.padding + o.spacing, '', 'no auto layout → no spacing / padding');

const gradient = node('RECTANGLE', { fills: [{ type: 'GRADIENT_LINEAR', visible: true }], strokes: [], cornerRadius: 0, effects: [] });
assert.equal((await capture(gradient)).recs[0].fill, 'gradient_linear');
const hidden = node('RECTANGLE', { fills: [solid(1, 1, 1, { visible: false }), solid(1, 0, 0)], strokes: [], cornerRadius: 0, effects: [] });
assert.equal((await capture(hidden)).recs[0].fill, '#FF0000', 'invisible fills are ignored');
const boundFill = node('RECTANGLE', { fills: [solid(1, 0, 0, { boundVariables: { color: { id: 'VariableID:1:2' } } })], strokes: [], cornerRadius: 0, effects: [] });
assert.equal((await capture(boundFill)).recs[0].fill, 'v=VariableID:1:2');

// text without a text style: a readable summary, not raw JSON
const plain = node('TEXT', {
  name: 'Plain', characters: 'x', textStyleId: '', fontName: { family: 'Roboto', style: 'Medium', variationSettings: { wght: 500 } }, fontSize: 12,
  lineHeight: { unit: 'PIXELS', value: 24 }, letterSpacing: { unit: 'PIXELS', value: 1.6000000238 }, fills: [], strokes: [], cornerRadius: 0, effects: [],
});
assert.equal((await capture(plain)).recs[0].text, 'Roboto Medium · 12px · lh 24px · ls 1.6px', 'readable font summary');

// size sanity: strings are shared, so repeated values cost one table entry
P.resetStrings();
const many = node('FRAME', { name: 'Row', fills: [solid(1, 1, 1)], fillStyleId: 'S:same,', strokes: [], cornerRadius: 0, effects: [], layoutMode: 'NONE', children: [] });
many.children = Array.from({ length: 200 }, () => node('RECTANGLE', { name: 'Dot', fills: [solid(0, 0, 0)], fillStyleId: 'S:same,', strokes: [], cornerRadius: 0, effects: [] }));
const big = await P.captureVisual(many);
assert.equal(big.nodes.length, 201);
const distinct = new Set(P.getStrings());
assert.ok(distinct.size < 20, `200 similar layers share their strings (table has ${distinct.size} entries)`);

console.log('✅ plugin checks passed');
