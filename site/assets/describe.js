// Shared by the Node scripts (Confluence page) and the browser (detail page),
// so both always say exactly the same thing. No DOM / Node APIs in here.
// Descriptions are returned as "token" lines: [{t:'text'|'code', v}] so each
// renderer can format them its own way (HTML or Confluence storage format).

const T = (v) => ({ t: 'text', v: String(v) });
const C = (v) => ({ t: 'code', v: String(v) });
const N = (v) => ({ t: 'note', v: String(v) });   // secondary remark, shown in light grey
const ARROW = ' → ';

export function nodeLink(branchUrl, nodeId) {
  try {
    const u = new URL(branchUrl);
    u.search = '';
    u.hash = '';
    u.searchParams.set('node-id', String(nodeId).replace(':', '-'));
    return u.toString();
  } catch {
    return branchUrl;
  }
}

// The library URL is the branch URL without its "/branch/<branch key>" part.
// Node IDs are identical in library and branch, so the same node-id works in both.
export function libraryUrl(branchUrl) {
  try {
    const u = new URL(branchUrl);
    const parts = u.pathname.split('/').filter(Boolean);
    const b = parts.indexOf('branch');
    if (b === -1) return branchUrl;
    parts.splice(b, 2);
    u.pathname = '/' + parts.join('/');
    u.search = '';
    u.hash = '';
    return u.toString();
  } catch {
    return branchUrl;
  }
}

// Component links go to the library, because that is where developers and testers
// look (and the branch is deleted after the merge). Components that were added
// exist only in the branch until the merge, so those link there.
export const libLink = (entry, nodeId) => nodeLink(libraryUrl(entry.branch.url), nodeId);
export const branchLink = (entry, nodeId) => nodeLink(entry.branch.url, nodeId);

// A leading Jira key is dropped from a title ("CXI-2133-Priority-Fix-4" → "Priority-Fix-4").
// Only used as a fallback for old entries that have no changelog number.
export function displayTitle(e) {
  return String(e.title || '').replace(/^[A-Z][A-Z0-9]+-\d+[\s_:–—-]*/, '').trim();
}

// The headline is just the changelog number, e.g. "v2026.11.27.15" — the same on the
// changelog site and as the Confluence page title. The branch name is not part of it.
export function entryHeadline(e) {
  return e.version || displayTitle(e) || String(e.title || '');
}

// ── merge status ─────────────────────────────────────────────────────────────
// 'in-review': the branch is not (completely) in the library yet.
// 'merged'   : everything the entry touched is in the library now.

export const isMerged = (e) => e.status === 'merged';
export const statusLabel = (e) => (isMerged(e) ? 'Merged' : 'In review');

// Added components exist only in the branch until the merge; afterwards they are in the library.
export const addedLink = (e, nodeId) => (isMerged(e) ? libLink(e, nodeId) : branchLink(e, nodeId));
// Removed components exist in the library until the merge; afterwards there is nothing to open.
export const removedLink = (e, nodeId) => (isMerged(e) ? null : libLink(e, nodeId));

const day = (s) => String(s || '').slice(0, 10);

export function statusLines(e) {
  const si = e.statusInfo || {};
  if (isMerged(e)) {
    return [si.mergedAt
      ? `All changes are now in the library (merged ${day(si.mergedAt)}).`
      : 'The library already matches the branch.'];
  }
  const out = [`The branch has not been merged into the library yet, so the library still shows the old state (checked ${day(si.checkedAt || e.updatedAt)}).`];
  if (si.done) {
    const names = (si.pending || []).slice(0, 8).map((p) => p.name).join(', ');
    const more = (si.pendingCount || 0) > 8 ? `, +${si.pendingCount - 8} more` : '';
    out.push(`${si.done} of ${si.total} changes are already in the library. Still missing: ${names}${more}.`);
  }
  return out;
}

export const linkNote = (e) =>
  isMerged(e)
    ? 'Links open the Figma library, which now contains all changes. Removed components no longer exist there, so they are not linked.'
    : 'Links open the Figma library. Until the branch is merged, the library still shows the old names. Added components exist only in the branch, so they link there.';

function join(items, sep = ', ') {
  const out = [];
  items.forEach((it, i) => {
    if (i) out.push(T(sep));
    out.push(...it);
  });
  return out;
}

function groupBy(list, keyFn) {
  const m = new Map();
  list.forEach((x) => {
    const k = keyFn(x);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(x);
  });
  return m;
}

const PROP_LABEL = {
  name: 'Layer name', fill: 'Fill', stroke: 'Stroke', radius: 'Corner radius', effect: 'Effect', layout: 'Layout',
  spacing: 'Spacing', padding: 'Padding', size: 'Size', text: 'Text style', content: 'Text',
  opacity: 'Opacity', visibility: 'Visibility', instance: 'Instance of',
};
const propLabel = (p) => PROP_LABEL[p] || (p.startsWith('binding:') ? `Binding (${p.slice(8)})` : p);
const SHOW_APPEARANCE_LINES = 8;

// "· 6 of 10 variants" — with the variant names right there when there are only a few, otherwise as a
// tooltip on the site. A 'count' token carries its plain text in `v`, so Confluence just prints it.
function countTok(a) {
  if (!a.total || a.total <= 1) return [];
  const names = a.names || [];
  const inline = a.variants <= 3 && names.length === a.variants ? ` (${names.join(', ')})` : '';
  return [{
    t: 'count',
    v: ` · ${a.variants} of ${a.total} variants${inline}`,
    names: a.variants > 3 ? names : [],
    more: a.variants > 3 ? Math.max(0, a.variants - names.length) : 0,
  }];
}


// ── readable values ──────────────────────────────────────────────────────────
// The snapshots store layout, padding and size the way Figma reports them ("HORIZONTAL MIN/MIN FIXED/HUG",
// "0 0 2 2", "16x20"). For people those become "width fixed → fill", "top & bottom 0 → 2", "16 × 20".
// Done here, when an entry is displayed, so entries that were written earlier read the same way.

const cap = (x) => (x ? x[0].toUpperCase() + x.slice(1).toLowerCase() : x);

// "HORIZONTAL MIN/CENTER FIXED/HUG" | "HUG/HUG" | "VERTICAL SPACE_BETWEEN/MIN" → named parts, or null
function parseLayout(raw) {
  const t = String(raw || '').trim().split(/\s+/).filter(Boolean);
  const out = { dir: null, main: null, cross: null, w: null, h: null };
  let sizing = null;
  if (/^(HORIZONTAL|VERTICAL)$/.test(t[0] || '')) {
    out.dir = t[0];
    const a = (t[1] || '').split('/');
    out.main = a[0] || null; out.cross = a[1] || null;
    sizing = t[2];
  } else if (t.length === 1) sizing = t[0];
  else if (t.length) return null;
  if (sizing) { const z = sizing.split('/'); out.w = z[0] || null; out.h = z[1] || null; }
  return out;
}
const ALIGN_H = { MIN: 'left', CENTER: 'center', MAX: 'right', SPACE_BETWEEN: 'space between' };
const ALIGN_V = { MIN: 'top', CENTER: 'middle', MAX: 'bottom', SPACE_BETWEEN: 'space between' };
// With a horizontal layout the main axis runs left → right; with a vertical one top → bottom.
function layoutFacts(l) {
  const horiz = l.dir === 'HORIZONTAL';
  const vert = l.dir === 'VERTICAL';
  const mainH = horiz; // main axis is the horizontal one
  const alignH = !l.dir ? null : (mainH ? l.main : l.cross);
  const alignV = !l.dir ? null : (mainH ? l.cross : l.main);
  return {
    direction: l.dir ? l.dir.toLowerCase() : 'none',
    'horizontal alignment': alignH ? (ALIGN_H[alignH] || alignH.toLowerCase()) : null,
    'vertical alignment': alignV ? (ALIGN_V[alignV] || alignV.toLowerCase()) : null,
    width: l.w ? l.w.toLowerCase() : null,
    height: l.h ? l.h.toLowerCase() : null,
    _vert: vert,
  };
}
function layoutDiff(from, to) {
  const a = parseLayout(from); const b = parseLayout(to);
  if (!a || !b) return null;
  const fa = layoutFacts(a); const fb = layoutFacts(b);
  const out = [];
  for (const k of ['width', 'height', 'direction', 'horizontal alignment', 'vertical alignment']) {
    if (fa[k] !== fb[k]) out.push([k, fa[k] || 'none', fb[k] || 'none']);
  }
  return out.length ? out : null;
}

// padding / stroke widths are stored as "left right top bottom"
const SIDES = ['left', 'right', 'top', 'bottom'];
function paddingDiff(from, to) {
  const a = String(from).trim().split(/\s+/); const b = String(to).trim().split(/\s+/);
  if (a.length !== 4 || b.length !== 4 || ![...a, ...b].every((x) => /^-?[\d.]+$/.test(x))) return null;
  const groups = new Map();
  SIDES.forEach((side, i) => {
    if (a[i] === b[i]) return;
    const k = `${a[i]}|${b[i]}`;
    if (!groups.has(k)) groups.set(k, { from: a[i], to: b[i], sides: [] });
    groups.get(k).sides.push(side);
  });
  if (!groups.size) return null;
  const nameOf = (sides) => {
    if (sides.length === 4) return 'all sides';
    const has = (x) => sides.includes(x);
    if (sides.length === 2 && has('top') && has('bottom')) return 'top & bottom';
    if (sides.length === 2 && has('left') && has('right')) return 'left & right';
    return ['top', 'right', 'bottom', 'left'].filter(has).join(', ');
  };
  return [...groups.values()].map((g) => [nameOf(g.sides), g.from, g.to]);
}

// Tokens for "<what>: <from> → <to>" pairs, separated by commas.
const pairTokens = (pairs) => pairs.flatMap(([what, f, t], i) => [...(i ? [T(', ')] : []), T(`${what} `), C(f), T(ARROW), C(t)]);
const sizeText = (v) => { const m = /^([\d.]+)x([\d.]+)$/.exec(String(v)); return m ? `${m[1]} × ${m[2]}` : v; };

// → the tokens that follow "<layer> · <Property>: ", or null to fall back to "<from> → <to>"
function readableChange(a) {
  if (a.prop === 'layout') { const d = layoutDiff(a.from, a.to); return d ? pairTokens(d.map(([k, f, t]) => [k, cap(f), cap(t)])) : null; }
  if (a.prop === 'padding') { const d = paddingDiff(a.from, a.to); return d ? pairTokens(d) : null; }
  if (a.prop === 'size') return [C(sizeText(a.from)), T(ARROW), C(sizeText(a.to))];
  return null;
}

// One line of "what changed inside a variant". `a` = { layer, prop, from, to, variants, total, names }
function appearanceLine(a) {
  const where = a.layer === '(variant)' ? 'Variant' : a.layer;
  if (a.prop === 'layer-added') return [T('Layer added: '), C(a.layer), T(` (${a.to})`), ...countTok(a)];
  if (a.prop === 'layer-removed') return [T('Layer removed: '), C(a.layer), T(` (${a.from})`), ...countTok(a)];
  if (a.prop === 'graphic') {
    return a.from || a.to
      ? [T(`${where} · Graphic replaced: `), C(a.from), T(ARROW), C(a.to), ...countTok(a)]
      : [T(`${where} · Graphic replaced`), ...countTok(a)];
  }
  const nice = readableChange(a);
  if (nice) return [T(`${where} · ${propLabel(a.prop)}: `), ...nice, ...countTok(a)];
  return [T(`${where} · ${propLabel(a.prop)}: `), C(a.from), T(ARROW), C(a.to), ...countTok(a)];
}

// A change that applies to several components (entry.sharedAppearance[i]) — same wording, no variant counts.
export function describeShared(s) {
  return appearanceLine({ layer: s.layer, prop: s.prop, from: s.from, to: s.to });
}
export const SHARED_TITLE = 'Across components';

// What changed inside the variants that changed appearance (needs schema-2 snapshots on both sides).
function appearanceLines(c) {
  const list = c.appearance || [];
  const out = [];
  list.slice(0, SHOW_APPEARANCE_LINES).forEach((a) => out.push(appearanceLine(a)));
  const hidden = Math.max(0, list.length - SHOW_APPEARANCE_LINES) + (c.appearanceMore || 0);
  if (hidden) out.push([T(`+${hidden} more appearance change${hidden === 1 ? '' : 's'}`)]);
  if (c.appearanceShared) {
    const n = c.appearanceShared;
    out.push([N(`${list.length ? '+' : ''}${n} more change${n === 1 ? '' : 's'} shared with other components (see “${SHARED_TITLE}”)`)]);
  }
  if (c.appearanceUnexplained) {
    // The fingerprint says "changed" but the layer details can't explain it (a property we don't read,
    // or layers we could not match up). Say so instead of leaving the reader guessing.
    const n = c.appearanceUnexplained;
    const v = `${n} variant${n === 1 ? '' : 's'}`;
    out.push([T(list.length || c.appearanceShared ? `Other appearance changes not captured in detail: ${v}` : `Details not captured for this change (${v})`)]);
  }
  return out;
}

// → { was: oldName|null, lines: Token[][] }
export function describeComponent(c) {
  const lines = [];
  c.propRenames.forEach((r) => lines.push([T('Property '), C(r.from), T(ARROW), C(r.to)]));
  for (const [prop, list] of groupBy(c.valueRenames, (v) => v.property)) {
    lines.push([T(`${prop}: `), ...join(list.map((v) => [C(v.from), T(ARROW), C(v.to)]))]);
  }
  c.propsAdded.forEach((p) => lines.push([T('Property added: '), C(p)]));
  c.propsRemoved.forEach((p) => lines.push([T('Property removed: '), C(p)]));
  for (const [prop, list] of groupBy(c.valuesAdded, (v) => v.property)) {
    lines.push([T(`${prop}: value added `), ...join(list.map((v) => [C(v.value)]))]);
  }
  for (const [prop, list] of groupBy(c.valuesRemoved, (v) => v.property)) {
    lines.push([T(`${prop}: value removed `), ...join(list.map((v) => [C(v.value)]))]);
  }
  c.defaultsChanged.forEach((d) => lines.push([T('Default of '), C(d.property), T(': '), C(d.from), T(ARROW), C(d.to)]));
  const variants = (n) => `${n} variant${n === 1 ? '' : 's'}`;
  if (c.variantsAdded) lines.push([T(`${variants(c.variantsAdded)} added`)]);
  if (c.variantsRemoved) lines.push([T(`${variants(c.variantsRemoved)} removed`)]);
  if (c.description) lines.push([T('Description changed')]);
  if (c.moved) lines.push([T('Moved from page '), C(c.moved.from), T(' to '), C(c.moved.to)]);
  if (c.visual) {
    // A 'meter' token carries its plain text in `v`: the site draws a bar + "15 / 48",
    // the Confluence page just prints the text.
    lines.push(c.visual.total > 1
      ? [{ t: 'meter', changed: c.visual.changed, total: c.visual.total,
           v: `Appearance changed in ${c.visual.changed} of ${c.visual.total} variants` }]
      : [T('Appearance changed')]);
    lines.push(...appearanceLines(c));
  }
  if (!lines.length) lines.push([T(c.oldName ? 'Name only' : '—')]);
  return { was: c.oldName, lines };
}

// What kind of change a style / variable row is. Shown as a colored badge (site) or a
// status lozenge (Confluence) in its own column, so the text itself needs no prefix.
//   tone: 'add' (green) · 'change' (orange) · 'remove' (red)
export function changeBadge(item, kind) {
  if (kind === 'added') return { tone: 'add', label: 'Added' };
  if (kind === 'removed') return { tone: 'remove', label: 'Removed' };
  const valueChanged = Boolean(item.value) || Boolean(item.values && item.values.length);
  const onlyRenamed = Boolean(item.oldName) && !valueChanged && !item.description && !item.oldCollection;
  return { tone: 'change', label: onlyRenamed ? 'Renamed' : 'Changed' };
}

export function describeStyle(s, kind) {
  if (kind === 'added') return [[C(s.value)]];
  if (kind === 'removed') return [[T('was '), C(s.value)]];
  const lines = [];
  if (s.oldName) lines.push([T('Renamed from '), C(s.oldName)]);
  if (s.value) lines.push([T('Value '), C(s.value.from), T(ARROW), C(s.value.to)]);
  if (s.description) lines.push([T('Description changed')]);
  return lines;
}

export function describeVariable(v, kind) {
  const entries = (obj) => Object.entries(obj || {});
  if (kind === 'added') {
    return [join(entries(v.values).map(([m, val]) => (entries(v.values).length > 1 ? [T(`${m} `), C(val)] : [C(val)])))];
  }
  if (kind === 'removed') {
    return [[T('was '), ...join(entries(v.values).map(([, val]) => [C(val)]))]];
  }
  const lines = [];
  if (v.oldName) lines.push([T('Renamed from '), C(v.oldName)]);
  if (v.oldCollection) lines.push([T('Moved from collection '), C(v.oldCollection)]);
  (v.values || []).forEach((x) => {
    lines.push([T(v.values.length > 1 ? `${x.mode}: ` : 'Value '), C(x.from), T(ARROW), C(x.to)]);
  });
  if (v.description) lines.push([T('Description changed')]);
  return lines;
}

export function groupByPage(list) {
  const m = groupBy(list, (c) => c.page || '—');
  return [...m.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([page, items]) => ({ page, items: items.slice().sort((a, b) => a.name.localeCompare(b.name)) }));
}

export function headlineText(e) {
  const s = e.summary;
  const c = s.components;
  const out = [];
  const nothing =
    !c.affected && !c.added && !c.removed &&
    !s.styles.added && !s.styles.removed && !s.styles.changed &&
    !s.variables.added && !s.variables.removed && !s.variables.changed &&
    !s.pages.added && !s.pages.removed && !s.pages.renamed;
  if (nothing) {
    out.push('No differences found between the library snapshot and the branch.');
    return out;
  }
  out.push(
    s.namingOnly
      ? 'Naming-only change. Nothing visual changed, and no styles, variables or documentation changed.'
      : 'This branch changes more than names — see the sections below for details.'
  );
  const parts = [];
  if (c.renamed) parts.push(`${c.renamed} renamed`);
  if (c.propertyChanges) parts.push(`${c.propertyChanges} with property or value changes`);
  if (c.visualChanges) parts.push(`${c.visualChanges} with appearance changes`);
  if (c.descriptionChanges) parts.push(`${c.descriptionChanges} with description changes`);
  if (c.added) parts.push(`${c.added} added`);
  if (c.removed) parts.push(`${c.removed} removed`);
  // Removed components only exist in the library, so the total is branch + removed.
  out.push(`${c.affected + c.added + c.removed} of ${c.branch + c.removed} components are affected${parts.length ? ': ' + parts.join(', ') : ''}.`);
  const other = [];
  const st = s.styles;
  if (st.added || st.removed || st.changed) other.push(`Styles: ${st.added} added, ${st.removed} removed, ${st.changed} changed`);
  const va = s.variables;
  if (va.added || va.removed || va.changed) other.push(`Variables: ${va.added} added, ${va.removed} removed, ${va.changed} changed`);
  const pg = s.pages;
  if (pg.added || pg.removed || pg.renamed) other.push(`Pages: ${pg.added} added, ${pg.removed} removed, ${pg.renamed} renamed`);
  if (other.length) out.push(other.join(' · '));
  return out;
}

export function guidance(e) {
  const s = e.summary;
  const c = s.components;
  const dev = [];
  const qa = [];
  if (s.namingOnly) {
    dev.push('The visuals are identical, so no CSS or token changes are expected.');
  } else {
    dev.push('Check the sections below for appearance, style and variable changes. Those can require code changes.');
  }
  if (c.renamed || c.propertyChanges) {
    dev.push('If your code, Storybook mappings or Dev Mode snippets reference Figma names of components, variant properties or variant values, update them with the tables below.');
  }
  if (s.namingOnly) {
    qa.push('No visual regression is expected. Spot-check the affected screens against the current build.');
  } else {
    qa.push('Test the components marked with appearance changes, and everything that uses changed styles or variables.');
  }
  qa.push('Use “Changes per component” as a checklist. Each component lists exactly what changed and links to Figma.');
  if (c.renamed || c.propertyChanges) {
    qa.push('Update test cases and test data that mention old names (for example a state that was renamed).');
  }
  return { dev, qa };
}

export function limitList(list, max = 8) {
  return { shown: list.slice(0, max), more: Math.max(0, list.length - max) };
}

export const SCOPE_TEXT =
  'Compared automatically from two Figma snapshots (library vs. branch), matched by node ID: pages, styles, variables, component names, descriptions, variant properties and values, and a fingerprint of each component’s appearance (fills, strokes, radii, effects, spacing, text, bindings). Not compared: overrides inside nested instances and prototype interactions. The appearance fingerprint tells you that something changed, not which property.';
