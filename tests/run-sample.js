// Builds a small library + branch snapshot pair, runs the whole pipeline in
// dry-run mode and asserts the interesting cases. Run with: npm test
import { mkdirSync, writeFileSync, readFileSync, rmSync } from 'fs';
import { execFileSync } from 'child_process';
import assert from 'assert';

const dir = 'tests/out';
rmSync(dir, { recursive: true, force: true });
mkdirSync(`${dir}/in/branches`, { recursive: true });

const library = {
  schema: 1,
  meta: { kind: 'library', fileName: 'IW Design Library', takenAt: '2026-11-24T10:00:00.000Z' },
  pages: { '0:1': 'Buttons', '0:2': 'Inputs' },
  styles: {
    'S:1': { t: 'paint', n: 'Brand/500', d: '', v: '#2194FF' },
    'S:2': { t: 'text', n: 'Body/M', d: '', v: 'Inter Regular · 16px · lh 24px' },
  },
  variables: {
    'V:1': { c: 'Color Styles', n: 'Footer Greece/800', t: 'COLOR', d: '', v: { 'Mode 1': '#1A3362' } },
    'V:2': { c: 'Spacings', n: 'spacing-04', t: 'FLOAT', d: '', v: { 'Mode 1': '4' } },
  },
  components: {
    '1:1': {
      n: 'Primary Buttons', d: '', pg: 'Buttons', k: 'set',
      p: {
        Type: { t: 'VARIANT', dv: 'Text', o: ['Text', 'Icon'] },
        State: { t: 'VARIANT', dv: 'Default', o: ['Default', 'Mouseover', 'Focused'] },
        'Label#10:1': { t: 'TEXT', dv: 'Button' },
      },
      vs: [
        ['1:2', 'Type=Text, State=Default', 'v1'],
        ['1:3', 'Type=Text, State=Mouseover', 'v2'],
        ['1:4', 'Type=Icon, State=Focused', 'v3'],
      ],
    },
    '2:1': {
      n: 'Input Text', d: '', pg: 'Inputs', k: 'set',
      p: { State: { t: 'VARIANT', dv: 'Default', o: ['Default', 'Mouseover'] } },
      vs: [['2:2', 'State=Default', 'i1'], ['2:3', 'State=Mouseover', 'i2']],
    },
    '3:1': { n: '.AvatarSmall', d: '', pg: 'Buttons', k: 'component', p: {}, vs: [], vh: 'a1' },
    '3:2': { n: '.Divider', d: '', pg: 'Buttons', k: 'component', p: {}, vs: [], vh: 'd1' },
    '4:1': { n: 'Old Card', d: '', pg: 'Inputs', k: 'component', p: {}, vs: [], vh: 'o1' },
  },
};

const branch = JSON.parse(JSON.stringify(library));
branch.meta = {
  kind: 'branch', fileName: 'CXI-0000-Sample', takenAt: '2026-11-24T12:00:00.000Z',
  branchUrl: 'https://www.figma.com/design/LIBKEY/branch/BRKEY1/IW-Design-Library',
  branchKey: 'BRKEY1', ticket: 'cxi-1234', title: '',
};
branch.styles['S:1'].v = '#1575CF';                                   // value change
branch.styles['S:2'].n = 'Body/Medium';                               // rename
branch.styles['S:3'] = { t: 'paint', n: 'Brand/900', d: '', v: '#001A33' }; // added
branch.variables['V:2'].v['Mode 1'] = '8';                            // value change
branch.variables['V:3'] = { c: 'Spacings', n: 'spacing-08', t: 'FLOAT', d: '', v: { 'Mode 1': '8' } }; // added
branch.components['1:1'] = {
  n: 'Primary Button', d: '', pg: 'Buttons', k: 'set',
  p: {
    Content: { t: 'VARIANT', dv: 'Text', o: ['Text', 'Icon'] },
    State: { t: 'VARIANT', dv: 'Default', o: ['Default', 'Hover', 'Focus'] },
    'Label text#10:1': { t: 'TEXT', dv: 'Button' },
  },
  vs: [
    ['1:2', 'Content=Text, State=Default', 'v1'],
    ['1:3', 'Content=Text, State=Hover', 'CHANGED'],
    ['1:4', 'Content=Icon, State=Focus', 'v3'],
  ],
};
branch.components['2:1'] = {
  n: 'Input Text', d: '', pg: 'Inputs', k: 'set',
  p: { State: { t: 'VARIANT', dv: 'Default', o: ['Default', 'Hover'] } },
  vs: [['2:2', 'State=Default', 'i1'], ['2:3', 'State=Hover', 'i2']],
};
branch.components['3:1'].n = '.Avatar Base S';                        // name only
branch.components['3:2'].vh = 'd2';                                   // standalone visual change
delete branch.components['4:1'];                                      // removed
branch.components['5:1'] = { n: 'New Chip', d: '', pg: 'Inputs', k: 'component', p: {}, vs: [], vh: 'c1' }; // added

writeFileSync(`${dir}/in/library.json`, JSON.stringify(library));
writeFileSync(`${dir}/in/branches/BRKEY1.json`, JSON.stringify(branch));

const base = ['scripts/run-comparison.js', '--dry-run', '--branches-dir', `${dir}/in/branches`, '--out', dir];
const run = (runNumber = '7', lib = `${dir}/in/library.json`, data = `${dir}/data`) =>
  execFileSync('node', [...base, '--library', lib, '--file', `${dir}/in/branches/BRKEY1.json`, '--data-dir', data],
    { encoding: 'utf8', env: { ...process.env, GITHUB_RUN_NUMBER: runNumber } });
// "someone saved a new library snapshot" → re-check all entries that are still in review
const recheck = (lib) =>
  execFileSync('node', [...base, '--recheck', '--library', lib, '--data-dir', `${dir}/data`], { encoding: 'utf8' });
const readEntry = (data = `${dir}/data`) => JSON.parse(readFileSync(`${data}/entries/BRKEY1.json`, 'utf8'));

console.log(run());
const entry = JSON.parse(readFileSync(`${dir}/data/entries/BRKEY1.json`, 'utf8'));
const s = entry.summary;

assert.equal(s.components.renamed, 2, 'two renamed components');
assert.equal(s.components.propertyChanges, 2, 'two components with property/value changes');
assert.equal(s.components.visualChanges, 2, 'visual change in set variant + standalone');
assert.equal(s.components.added, 1);
assert.equal(s.components.removed, 1);
assert.equal(s.namingOnly, false);
assert.equal(s.styles.changed, 2);
assert.equal(s.styles.added, 1);
assert.equal(s.variables.changed, 1);
assert.equal(s.variables.added, 1);
assert.equal(entry.ticket.key, 'CXI-1234');

const prim = entry.components.changed.find((c) => c.id === '1:1');
assert.deepEqual(prim.propRenames.map((r) => `${r.from}>${r.to}`).sort(), ['Label>Label text', 'Type>Content']);
assert.deepEqual(prim.valueRenames.map((v) => `${v.property}:${v.from}>${v.to}`).sort(), ['State:Focused>Focus', 'State:Mouseover>Hover']);
assert.equal(prim.valuesAdded.length + prim.valuesRemoved.length, 0, 'renames must not show up as added/removed values');
assert.equal(prim.visual.changed, 1);
assert.equal(entry.renames.values.find((v) => v.from === 'Mouseover').components.length, 2, 'Mouseover→Hover aggregated over both sets');

// ── changelog number: Vienna date + run number, same scheme as the other changelog
assert.match(entry.version, /^v\d{4}\.\d{2}\.\d{2}\.7$/, 'version = v<date>.<run number>');

// ── links: library for everything that exists there, branch only for added components
const html = readFileSync(`${dir}/confluence-BRKEY1.html`, 'utf8');
const LIB = 'https://www.figma.com/design/LIBKEY/IW-Design-Library';
const BR = 'https://www.figma.com/design/LIBKEY/branch/BRKEY1/IW-Design-Library';
assert.ok(html.includes(`${LIB}?node-id=1-1`), 'changed component links to the library');
assert.ok(html.includes(`${LIB}?node-id=4-1`), 'removed component links to the library');
assert.ok(html.includes(`${BR}?node-id=5-1`), 'added component links to the branch');
assert.ok(!html.includes(`${BR}?node-id=1-1`), 'no branch link for changed components');
assert.ok(html.includes('>Figma library</a>') && html.includes('>Figma branch</a>'), 'both header links present');
assert.ok(html.includes(`Changelog number <strong>${entry.version}</strong>`), 'number shown on the Confluence page');

// ── status: right after the comparison the branch is not in the library yet
assert.equal(entry.status, 'in-review');
assert.equal(entry.statusInfo.done, 0);
assert.equal(entry.statusInfo.total, 11, '4 changed + 1 added + 1 removed components, 2+1 styles, 1+1 variables');
assert.ok(html.includes('>IN REVIEW<'), 'status macro on the Confluence page');

// Re-running updates the same entry (no duplicate) and keeps the changelog number
run('8');
const again = JSON.parse(readFileSync(`${dir}/data/entries/BRKEY1.json`, 'utf8'));
assert.equal(again.version, entry.version, 'number stays stable when a branch is compared again');
const index = JSON.parse(readFileSync(`${dir}/data/entries.json`, 'utf8'));
assert.equal(index.length, 1, 'idempotent per branch key');

// ── partly merged: only one of the touched components made it into the library
const partial = JSON.parse(JSON.stringify(library));
partial.meta.takenAt = '2026-11-25T08:00:00.000Z';
partial.components['1:1'] = branch.components['1:1'];
writeFileSync(`${dir}/in/library-partial.json`, JSON.stringify(partial));
recheck(`${dir}/in/library-partial.json`);
let e2 = readEntry();
assert.equal(e2.status, 'in-review');
assert.equal(e2.statusInfo.done, 1);
assert.equal(e2.statusInfo.pendingCount, 10);
assert.equal(e2.version, entry.version);

// ── merged: the library now equals the branch (what a merge produces)
const mergedLib = JSON.parse(JSON.stringify(branch));
mergedLib.meta = { kind: 'library', fileName: 'IW Design Library', takenAt: '2026-11-26T09:00:00.000Z' };
writeFileSync(`${dir}/in/library-merged.json`, JSON.stringify(mergedLib));
recheck(`${dir}/in/library-merged.json`);
e2 = readEntry();
assert.equal(e2.status, 'merged');
assert.equal(e2.statusInfo.done, e2.statusInfo.total);
assert.ok(e2.statusInfo.mergedAt, 'merge date is recorded');
assert.equal(e2.version, entry.version, 'number survives the status change');
const mergedHtml = readFileSync(`${dir}/confluence-BRKEY1.html`, 'utf8');
assert.ok(mergedHtml.includes('>MERGED<'), 'Confluence page shows MERGED');
assert.ok(mergedHtml.includes(`${LIB}?node-id=5-1`), 'added component now links to the library');
assert.ok(!mergedHtml.includes('node-id=4-1'), 'removed component is no longer linked');
assert.ok(!mergedHtml.includes('/branch/BRKEY1/IW-Design-Library?node-id=5-1'), 'no branch link left for added components');
assert.equal(JSON.parse(readFileSync(`${dir}/data/entries.json`, 'utf8'))[0].status, 'merged', 'overview shows merged');

// a merged entry is final: another library snapshot does not touch it
const mtime = readFileSync(`${dir}/data/entries/BRKEY1.json`, 'utf8');
recheck(`${dir}/in/library-partial.json`);
assert.equal(readFileSync(`${dir}/data/entries/BRKEY1.json`, 'utf8'), mtime, 'merged entries are not re-checked');

// ── comparing a branch that is already identical to the library → merged right away
const e3 = (run('9', `${dir}/in/library-merged.json`, `${dir}/data-already`), readEntry(`${dir}/data-already`));
assert.equal(e3.status, 'merged');
assert.equal(e3.statusInfo.total, 0);
assert.equal(e3.statusInfo.mergedAt, null);

// ── headline = the changelog number only (nothing behind it), same on site and Confluence
const { entryHeadline, displayTitle } = await import('../site/assets/describe.js');
const V = 'v2026.11.27.15';
for (const title of ['CXI-2133-Priority-Fix-4', 'CXI-2113-Color-Ramp', 'Priority-Fix-4', '', 'CXI-2133']) {
  assert.equal(entryHeadline({ version: V, title }), V, `headline is only the number (title "${title}")`);
}
assert.equal(entryHeadline(e3), e3.version, 'sample entry headline is just the number');
assert.equal(e3.title, 'CXI-0000-Sample', 'the stored title is unchanged');
// old entries without a number fall back to the title (without the ticket key)
assert.equal(entryHeadline({ title: 'CXI-2133-Priority-Fix-4' }), 'Priority-Fix-4');
assert.equal(entryHeadline({ title: 'CXI-2133' }), 'CXI-2133');
assert.equal(displayTitle({ title: 'Fix-4' }), 'Fix-4');

// ── the Confluence "Changelog entry" link opens the modal on the overview page (#<id>)
const { buildStorage } = await import('../scripts/lib/confluence.js');
const withSite = buildStorage(readEntry(), { siteUrl: 'https://compare.example.netlify.app/' });
assert.ok(withSite.includes('href="https://compare.example.netlify.app/#BRKEY1"'), 'link to the modal deep link');
assert.ok(!withSite.includes('detail.html'), 'no link to the standalone page');

// ── republish: rebuild the Confluence page from the stored entry (no new diff)
import { rmSync as rm } from 'fs';
rm(`${dir}/confluence-BRKEY1.html`, { force: true });
const before = readFileSync(`${dir}/data/entries/BRKEY1.json`, 'utf8');
execFileSync('node', [...base, '--republish', '--library', `${dir}/in/library-merged.json`, '--data-dir', `${dir}/data`], { encoding: 'utf8' });
const rebuilt = readFileSync(`${dir}/confluence-BRKEY1.html`, 'utf8');
assert.ok(rebuilt.includes('>MERGED<') && rebuilt.includes(`${LIB}?node-id=5-1`), 'republished page keeps the merged content');
assert.ok(rebuilt.includes('Changed components') === false);
assert.equal(readFileSync(`${dir}/data/entries/BRKEY1.json`, 'utf8'), before, 'republish does not change the entry data');

// ── detail view: fixed column grid, collapsible groups, appearance meter, plural wording
const { renderDetailBody } = await import('../site/assets/detail-view.js');
const { describeComponent } = await import('../site/assets/describe.js');
const css = readFileSync('site/assets/styles.css', 'utf8');
assert.ok(css.includes('table-layout: fixed'), 'tables use a fixed layout');

const small = readEntry();
const smallHtml = renderDetailBody(small);
const tables = smallHtml.match(/<table>/g) || [];
assert.equal((smallHtml.match(/<colgroup>/g) || []).length, tables.length, 'every table has a colgroup');
for (const m of smallHtml.matchAll(/<colgroup>([\s\S]*?)<\/colgroup>/g)) {
  const sum = [...m[1].matchAll(/width:(\d+)%/g)].reduce((a, x) => a + Number(x[1]), 0);
  assert.equal(sum, 100, 'column widths add up to 100%');
}
assert.ok(smallHtml.includes('<th>Was</th>'), 'the "Was" column stays');
const groupsSmall = (smallHtml.match(/<details class="group"/g) || []).length;
assert.ok(groupsSmall >= 2, 'component groups are <details>');
assert.equal((smallHtml.match(/<details class="group" open>/g) || []).length, groupsSmall, 'small entries: every group open');
assert.ok(smallHtml.includes('data-toggle-all="open"') && smallHtml.includes('data-toggle-all="close"'), 'expand / collapse all buttons');

// appearance: bar + "1 / 3" on the site, plain sentence for Confluence
assert.ok(smallHtml.includes('class="meter"') && /1 \/ 3/.test(smallHtml), 'appearance is drawn as a meter');
assert.ok(!smallHtml.includes('variant(s)'), 'no "variant(s)" on the site');
const prim2 = small.components.changed.find((c) => c.id === '1:1');
const meterToken = describeComponent(prim2).lines.flat().find((t) => t.t === 'meter');
assert.equal(meterToken.v, 'Appearance changed in 1 of 3 variants');
const confluenceHtml = buildStorage(small, {});
assert.ok(confluenceHtml.includes('Appearance changed in 1 of 3 variants') && !confluenceHtml.includes('variant(s)'), 'Confluence keeps the sentence');
const plural = (n) => describeComponent({ ...prim2, variantsAdded: n, visual: null, propRenames: [], valueRenames: [] }).lines[0][0].v;
assert.equal(plural(1), '1 variant added');
assert.equal(plural(3), '3 variants added');

// big entries start collapsed
const big = JSON.parse(JSON.stringify(small));
big.components.changed = Array.from({ length: 25 }, (_, i) => ({ ...prim2, id: `x${i}`, name: `Comp ${i}`, page: `Page ${i % 5}` }));
const bigHtml = renderDetailBody(big);
assert.equal((bigHtml.match(/<details class="group">/g) || []).length, 5, 'five groups');
assert.ok(!bigHtml.includes('<details class="group" open>'), 'more than 20 components: all groups collapsed');
const edge = JSON.parse(JSON.stringify(small));
edge.components.changed = big.components.changed.slice(0, 20);
assert.ok(renderDetailBody(edge).includes('<details class="group" open>'), 'exactly 20 components: still open');

// ── change type: badge per row, color swatches for hex values
const { changeBadge, describeStyle, describeVariable } = await import('../site/assets/describe.js');
assert.deepEqual(changeBadge({ value: { from: 'a', to: 'b' } }, 'changed'), { tone: 'change', label: 'Changed' });
assert.deepEqual(changeBadge({ oldName: 'x', value: null, description: null }, 'changed'), { tone: 'change', label: 'Renamed' }, 'only renamed → "Renamed"');
assert.deepEqual(changeBadge({ oldName: 'x', value: { from: 'a', to: 'b' } }, 'changed'), { tone: 'change', label: 'Changed' }, 'renamed + value → "Changed"');
assert.deepEqual(changeBadge({ oldName: 'x', values: [], description: null, oldCollection: null }, 'changed'), { tone: 'change', label: 'Renamed' }, 'variable: only renamed');
assert.deepEqual(changeBadge({ oldName: 'x', values: [{}] }, 'changed'), { tone: 'change', label: 'Changed' }, 'variable: value changed');
assert.deepEqual(changeBadge({}, 'added'), { tone: 'add', label: 'Added' });
assert.deepEqual(changeBadge({}, 'removed'), { tone: 'remove', label: 'Removed' });
assert.deepEqual(describeStyle({ value: '#D8F29C' }, 'added').flat().map((t) => t.v), ['#D8F29C'], 'no "Added:" prefix – the badge says it');
assert.deepEqual(describeStyle({ value: '#6A8F0E' }, 'removed').flat().map((t) => t.v), ['was ', '#6A8F0E']);
assert.deepEqual(describeVariable({ values: { 'Mode 1': '#1A3362' } }, 'added').flat().map((t) => t.v), ['#1A3362']);

const styleHtml = renderDetailBody(readEntry());
assert.ok(styleHtml.includes('<th>Change</th>') && styleHtml.includes('<th>Details</th>'), 'Styles / Variables have a Change column');
assert.equal((styleHtml.match(/badge-add/g) || []).length, 3, 'added: 1 style + 1 variable + 1 component');
assert.equal((styleHtml.match(/badge-remove/g) || []).length, 1, 'removed: 1 component (no removed style or variable in the sample)');
assert.ok((styleHtml.match(/badge-change/g) || []).length >= 3, 'changed rows are marked');
assert.ok(styleHtml.includes('>Renamed<'), 'a pure rename is labelled "Renamed"');
// swatches: #2194FF → rgb(33,148,255); #001A33 → rgb(0,26,51)
assert.ok(styleHtml.includes('background:rgba(33,148,255,1)'), 'swatch with the exact color of the old value');
assert.ok(styleHtml.includes('background:rgba(21,117,207,1)'), 'swatch for the new value');
assert.ok(styleHtml.includes('background:rgba(0,26,51,1)'), 'swatch for an added style');
assert.ok(styleHtml.includes('aria-hidden="true" style="background'), 'swatches are decorative for screen readers');
const withAlpha = JSON.parse(JSON.stringify(readEntry()));
withAlpha.styles.added[0].value = '#000000 (25%)';
assert.ok(renderDetailBody(withAlpha).includes('background:rgba(0,0,0,0.25)'), 'transparency is kept in the swatch');
const evil = JSON.parse(JSON.stringify(readEntry()));
evil.styles.added[0].name = '<img src=x onerror=alert(1)>';
assert.ok(!renderDetailBody(evil).includes('<img src=x'), 'style names stay escaped');

// Confluence: colored status labels instead of swatches
const cHtml = buildStorage(readEntry(), {});
assert.ok(cHtml.includes('>ADDED<') && cHtml.includes('>CHANGED<') && cHtml.includes('>RENAMED<'), 'status lozenges for the change types');
assert.ok(/colour">Green<\/ac:parameter><ac:parameter ac:name="title">ADDED/.test(cHtml), 'ADDED is green');
assert.ok(/colour">Yellow<\/ac:parameter><ac:parameter ac:name="title">CHANGED/.test(cHtml), 'CHANGED is yellow');
assert.ok(!cHtml.includes('swatch'), 'no swatches in Confluence');
assert.ok(!cHtml.includes('Added: <code>') && !cHtml.includes('Removed (was'), 'no duplicated "Added:" / "Removed (was" prefix');
{
  const removedLib = JSON.parse(JSON.stringify(readEntry()));
  removedLib.styles.removed = [{ id: 'S:9', type: 'paint', name: 'Old/Blue', value: '#0067C6' }];
  assert.ok(buildStorage(removedLib, {}).includes('>REMOVED<'), 'REMOVED lozenge');
  assert.ok(/colour">Red<\/ac:parameter><ac:parameter ac:name="title">REMOVED/.test(buildStorage(removedLib, {})), 'REMOVED is red');
  assert.ok(renderDetailBody(removedLib).includes('badge-remove'), 'removed badge on the site');
}

// ── component filter: toolbar markup (behaviour is covered by the browser-level tests)
const fHtml = renderDetailBody(readEntry());
assert.ok(fHtml.includes('class="filter-bar"') && fHtml.includes('id="comp-filter"'), 'filter bar with the input');
assert.ok(fHtml.includes('<label class="sr-only" for="comp-filter">'), 'the input has a label');
assert.ok(/data-filter-count[^>]*>4 components</.test(fHtml), 'counter starts at the number of changed components');
assert.ok(fHtml.includes('data-filter-empty') && fHtml.includes('data-filter-note'), 'empty state and hidden-note exist (hidden)');
assert.ok(/data-filter-empty hidden/.test(fHtml) && /data-filter-note hidden/.test(fHtml), 'both start hidden');
assert.ok(fHtml.indexOf('filter-bar') < fHtml.indexOf('<details class="group"'), 'bar sits above the groups');
assert.ok(!fHtml.includes('group-controls') && !fHtml.includes('section-head'), 'old expand/collapse placement is gone');
assert.ok(/<div class="filter-meta">[\s\S]*data-toggle-all="open"[\s\S]*data-toggle-all="close"/.test(fHtml), 'Expand / Collapse all are in the bar');
assert.ok(/data-filter-count[^>]*>25 components</.test(renderDetailBody(big)), 'counter for a big entry');
const oneGroup = JSON.parse(JSON.stringify(readEntry()));
oneGroup.components.changed = oneGroup.components.changed.map((c) => ({ ...c, page: 'Only' }));
const oneHtml = renderDetailBody(oneGroup);
assert.ok(oneHtml.includes('id="comp-filter"') && !oneHtml.includes('data-toggle-all'), 'a single group: filter yes, expand/collapse buttons no');
const oneComp = JSON.parse(JSON.stringify(readEntry()));
oneComp.components.changed = oneComp.components.changed.slice(0, 1);
assert.ok(/data-filter-count[^>]*>1 component</.test(renderDetailBody(oneComp)), 'singular counter');
const noChanged = JSON.parse(JSON.stringify(readEntry()));
noChanged.components.changed = [];
assert.ok(!renderDetailBody(noChanged).includes('comp-filter'), 'no filter when there are no changed components');
assert.ok(/\.filter-bar \{[^}]*position: sticky/.test(css), 'the bar is sticky');
assert.ok(/\[hidden\] \{ display: none !important; \}/.test(css), 'the hidden attribute really hides flex/grid elements');
assert.ok(/mark\.hl/.test(css), 'highlight style');

// ── header: the Interwetten logo instead of the "IW Design Library / Library comparisons" text
for (const page of ['site/index.html', 'site/detail.html']) {
  const h = readFileSync(page, 'utf8');
  const header = h.match(/<header class="site-header[\s\S]*?<\/header>/)[0];
  const svg = header.match(/<svg class="logo-wordmark"[\s\S]*?<\/svg>/);
  assert.ok(svg, `${page}: logo in the header`);
  assert.equal((svg[0].match(/<path/g) || []).length, 11, `${page}: the complete wordmark (11 shapes)`);
  assert.ok(/viewBox="0 0 119 20"/.test(svg[0]) && /fill="currentColor"/.test(svg[0]), `${page}: scalable, takes the text color`);
  assert.ok(/<a class="logo-mark" href="\.\/" aria-label="Interwetten[^"]*">/.test(header), `${page}: the logo links home and has an accessible name`);
  assert.ok(/aria-hidden="true"/.test(svg[0]), `${page}: the drawing itself is hidden from screen readers (the link has the label)`);
  assert.ok(!/class="brand"/.test(header) && !/Library comparisons<\/span>/.test(header), `${page}: the old brand text is gone`);
}
assert.ok(/\.logo-wordmark \{[^}]*height: 20px/.test(css) && !css.includes('.brand'), 'logo styles; old .brand styles removed');

// ── badges for components and pages, same colors as for styles and variables
{
  const ent = readEntry();
  const html2 = renderDetailBody(ent);
  const sec = (title) => { const i = html2.indexOf(`<h2>${title}</h2>`); const j = html2.indexOf('<h2>', i + 5); return html2.slice(i, j === -1 ? undefined : j); };
  const added = sec('Components added');
  assert.ok(added.includes('<th>Change</th>') && (added.match(/badge-add/g) || []).length === ent.components.added.length, 'Components added: one green badge per row');
  const removed = sec('Components removed');
  assert.ok(removed.includes('<th>Change</th>') && (removed.match(/badge-remove/g) || []).length === ent.components.removed.length, 'Components removed: one red badge per row');
  const per = sec('Changes per component');
  const renamedCount = ent.components.changed.filter((c) => c.oldName).length;
  assert.ok(renamedCount >= 2, 'sample has renamed components');
  assert.equal((per.match(/badge badge-change">Renamed</g) || []).length, renamedCount, 'every renamed component has an orange "Renamed" badge');
  assert.equal((per.match(/class="badge/g) || []).length, renamedCount, 'and only renamed ones are badged (not every changed component)');
  assert.ok(/<span class="badge badge-change">Renamed<\/span> <a class="comp"/.test(per), 'the badge sits right in front of the name');
  assert.ok(!/\.badge \+ a\.comp/.test('') && /\.badge \+ a\.comp/.test(css), 'spacing between badge and name');

  // pages
  const withPages = JSON.parse(JSON.stringify(ent));
  withPages.pages = { added: [{ id: 'p1', name: 'New page' }], removed: [{ id: 'p2', name: 'Old page ❌' }], renamed: [{ id: 'p3', name: 'Buttons', oldName: 'Buttons (old)' }] };
  const pageHtml = renderDetailBody(withPages);
  const pages = pageHtml.slice(pageHtml.indexOf('<h2>Pages</h2>'), pageHtml.indexOf('<h2>', pageHtml.indexOf('<h2>Pages</h2>') + 5));
  assert.ok(pages.includes('<table>') && !pages.includes('<ul'), 'Pages is a table now, not a plain list');
  assert.ok(/badge-change">Renamed</.test(pages) && /badge-add">Added</.test(pages) && /badge-remove">Removed</.test(pages), 'one badge per kind');
  assert.ok(pages.includes('Buttons (old)') && pages.includes('→') && pages.includes('Old page ❌'), 'names and the rename arrow are shown');

  // Confluence: the same, as status labels
  const cx = buildStorage(ent, {});
  const cxSec = (title) => { const i = cx.indexOf(`<h2>${title}</h2>`); const j = cx.indexOf('<h2>', i + 5); return cx.slice(i, j === -1 ? undefined : j); };
  assert.ok(cxSec('Components added').includes('>ADDED<') && /colour">Green/.test(cxSec('Components added')), 'Confluence: ADDED (green) for components');
  assert.ok(cxSec('Components removed').includes('>REMOVED<') && /colour">Red/.test(cxSec('Components removed')), 'Confluence: REMOVED (red) for components');
  assert.equal((cxSec('Changes per component').match(/title">RENAMED</g) || []).length, renamedCount, 'Confluence: RENAMED label per renamed component');
  const cxPages = buildStorage(withPages, {});
  const pagesCx = cxPages.slice(cxPages.indexOf('<h2>Pages</h2>'));
  assert.ok(pagesCx.includes('>RENAMED<') && pagesCx.includes('>ADDED<') && pagesCx.includes('>REMOVED<'), 'Confluence: all three labels for pages');
  assert.ok(!/<ul><li>Renamed: /.test(cxPages), 'no plain-text list for pages any more');

  // names from Figma stay text
  const evil2 = JSON.parse(JSON.stringify(ent));
  evil2.components.added[0].name = '<img src=x onerror=alert(1)>';
  evil2.components.changed[0].name = '<script>alert(1)</script>';
  evil2.components.changed[0].oldName = '<b>old</b>';
  evil2.pages = { added: [{ id: 'x', name: '<i>page</i>' }], removed: [], renamed: [] };
  const evilHtml = renderDetailBody(evil2) + buildStorage(evil2, {});
  assert.ok(!/<img src=x|<script>alert|<b>old<\/b>|<i>page<\/i>/.test(evilHtml), 'component and page names stay escaped next to the new badges');
}

console.log('✅ all assertions passed');
