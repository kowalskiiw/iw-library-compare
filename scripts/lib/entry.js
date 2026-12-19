// Turns a diff into the JSON entry that feeds BOTH the changelog detail page
// and the Confluence page.

const SEP = '\u0000';

// Same scheme as the existing changelog: Vienna date + the workflow run number,
// e.g. v2026.11.25.14. Assigned once; re-comparing a branch keeps its number.
export function makeVersion(now = new Date(), run = process.env.GITHUB_RUN_NUMBER || '0') {
  const date = now.toLocaleDateString('en-CA', { timeZone: 'Europe/Vienna' });
  return `v${date.replace(/-/g, '.')}.${run}`;
}

export function aggregateRenames(changed) {
  const props = new Map();
  const vals = new Map();
  for (const c of changed) {
    const ref = { id: c.id, name: c.name };
    c.propRenames.forEach((r) => {
      const k = r.from + SEP + r.to;
      if (!props.has(k)) props.set(k, { from: r.from, to: r.to, components: [] });
      props.get(k).components.push(ref);
    });
    c.valueRenames.forEach((v) => {
      const k = v.property + SEP + v.from + SEP + v.to;
      if (!vals.has(k)) vals.set(k, { property: v.property, from: v.from, to: v.to, components: [] });
      vals.get(k).components.push(ref);
    });
  }
  const byCount = (a, b) => b.components.length - a.components.length || a.from.localeCompare(b.from);
  return { properties: [...props.values()].sort(byCount), values: [...vals.values()].sort(byCount) };
}


// The same change often appears in many components (a style rebinding, a Fill/Hug change in every
// checkbox, the same header padding in six headers). Those lines are taken out of the components and
// listed once, with the components they apply to. Only changes seen in at least SHARE_MIN components
// qualify; "the same" means same layer name (last segment of the path), property, old and new value.
export const SHARE_MIN = 3;
const leafOf = (layer) => String(layer).split(' › ').pop();
// A color change reads the same on any layer (a style got a new hex, or layers were re-bound to another
// style), so for these the layer name is not part of "the same change".
const COLOR_PROPS = new Set(['fill', 'stroke', 'effect']);
const sigLeaf = (a) => (COLOR_PROPS.has(a.prop) ? '*' : leafOf(a.layer));
const sigOf = (a) => [sigLeaf(a), a.prop, a.from, a.to].join(SEP);

export function shareAppearance(changed, min = SHARE_MIN) {
  const groups = new Map();
  for (const c of changed) {
    for (const a of c.appearance || []) {
      const k = sigOf(a);
      if (!groups.has(k)) groups.set(k, { layers: new Set(), prop: a.prop, from: a.from, to: a.to, leaf: sigLeaf(a) === '*' ? null : leafOf(a.layer), items: new Map() });
      const g = groups.get(k);
      g.layers.add(a.layer);
      const prev = g.items.get(c.id);
      if (!prev || a.variants > prev.variants) g.items.set(c.id, { id: c.id, name: c.name, variants: a.variants, total: a.total });
    }
  }
  const shared = [...groups.entries()].filter(([, g]) => g.items.size >= min);
  if (!shared.length) return { changed, shared: [] };
  const keys = new Set(shared.map(([k]) => k));
  const out = changed.map((c) => {
    if (!c.appearance || !c.appearance.length) return c;
    const keep = [];
    let moved = 0;
    for (const a of c.appearance) {
      if (keys.has(sigOf(a))) moved++; else keep.push(a);
    }
    if (!moved) return c;
    return { ...c, appearance: keep, appearanceShared: moved };
  });
  const order = ['fill', 'stroke', 'text', 'content', 'instance', 'graphic', 'layout', 'padding', 'spacing', 'radius', 'effect', 'size'];
  const rank = (p) => { const i = order.indexOf(p); return i === -1 ? 50 : i; };
  const list = shared.map(([, g]) => ({
    layer: g.layers.size === 1 ? [...g.layers][0] : (g.leaf ? `… › ${g.leaf}` : 'Various layers'),
    prop: g.prop, from: g.from, to: g.to,
    components: [...g.items.values()],
  })).sort((x, y) => y.components.length - x.components.length || rank(x.prop) - rank(y.prop) || x.layer.localeCompare(y.layer));
  return { changed: out, shared: list };
}

export function buildEntry({ diff, library, branch, existing, ticket }) {
  const m = branch.meta || {};
  const id = m.branchKey || String(m.fileName || 'branch').toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const now = new Date().toISOString();
  const sharedResult = shareAppearance(diff.components.changed);
  return {
    id,
    version: (existing && existing.version) || makeVersion(),
    title: (m.title && m.title.trim()) || m.fileName || id,
    createdAt: (existing && existing.createdAt) || now,
    updatedAt: now,
    branch: { url: m.branchUrl, key: m.branchKey, fileName: m.fileName, snapshotAt: m.takenAt },
    library: { fileName: (library.meta || {}).fileName, snapshotAt: (library.meta || {}).takenAt },
    ticket: ticket || null,
    confluence: (existing && existing.confluence) || null,
    summary: diff.summary,
    pages: diff.pages,
    styles: diff.styles,
    variables: diff.variables,
    components: { ...diff.components, changed: sharedResult.changed },
    ...(sharedResult.shared.length ? { sharedAppearance: sharedResult.shared } : {}),
    renames: aggregateRenames(diff.components.changed),
  };
}

export function indexItem(e) {
  const s = e.summary;
  return {
    id: e.id,
    version: e.version,
    status: e.status || 'in-review',
    title: e.title,
    createdAt: e.createdAt,
    updatedAt: e.updatedAt,
    ticket: e.ticket,
    branchUrl: e.branch.url,
    confluenceUrl: e.confluence ? e.confluence.url : null,
    summary: {
      namingOnly: s.namingOnly,
      affected: s.components.affected + s.components.added + s.components.removed,
      renamed: s.components.renamed,
      propertyChanges: s.components.propertyChanges,
      visualChanges: s.components.visualChanges,
      styles: s.styles.added + s.styles.removed + s.styles.changed,
      variables: s.variables.added + s.variables.removed + s.variables.changed,
    },
  };
}
