// Public research dataset: programs → projects → papers, joined by stable ID through relations.json.
// Build-time only (imported by Astro frontmatter). Browser code must not import this module:
// the 3D scenes read programs.json directly and receive everything else through the DOM.
//
// Disclosure rule: only publications whose metadata is confirmed against the publisher record are
// public. Manuscripts (submitted, in preparation, withheld) are NOT read by this pipeline at all,
// and an unconfirmed record is never rendered. Integrity is checked at import time, so a broken or
// non-public reference fails the build instead of shipping.
import programsFile from './programs.json';
import publicationsFile from './publications.json';
import projectsFile from './projects.json';
import relationsFile from './relations.json';
import stationsFile from './stations.json';

export const programs = programsFile.programs;
export const incubator = programsFile.incubator;
export const allRegions = [...programs, incubator];
export const connections = programsFile.connections;
/** Confirmed publications only (publisher/Crossref-verified). */
export const published = publicationsFile.published;
if (published.some(r => r.verified !== 'crossref')) throw new Error('[research data] unverified record in published collection');
export const projects = projectsFile.projects;
// Each project names the owner-authored public source that approves its wording (as of 2026-11-29: CV v10,
// Research Software section, or an already-public page). Records are generated from the workspace
// shared/projects.json by sync-projects.mjs; internal study names and manuscripts never enter this file.
if (projects.some(p => typeof p.approvalSource !== 'string' || p.approvalSource.length < 12)) throw new Error('[research data] project lacks an approval source');
for (const p of projects) for (const m of p.media ?? []) if (!m.alt || m.alt.length < 20) throw new Error(`[research data] media without a descriptive alt text: ${p.id}`);
if (projects.some(p => p.publicDisclosureApproved !== true)) throw new Error('[research data] project lacks explicit public disclosure approval');
export const developmentStatement = projectsFile.developmentStatement;
export const lastVerified = publicationsFile.lastVerified;
/** Places on the conceptual site. Public, and free of project content (see stations.json). */
export const stations = stationsFile.stations;

export const TYPE_LABEL = { 'journal-article': 'Journal article', 'conference-paper': 'Conference paper' };
export const KIND_LABEL = { evidence: 'Published Research', development: 'Research Prototype' };
/** Development maturity of an approved project. Each label is a distinct, verifiable claim. */
export const MATURITY = {
  implemented: { label: 'Research Prototype', text: 'A working prototype is available.' },
  development: { label: 'Ongoing Research', text: 'In active development.' },
  experiments: { label: 'Ongoing Research', text: 'Studies are in progress.' },
  published: { label: 'Published Research', text: 'Supported by peer-reviewed publications.' },
  planned: { label: 'Planned Research', text: 'A defined research aim.' },
};
export const MATURITY_LABEL = Object.fromEntries(Object.entries(MATURITY).map(([k, v]) => [k, v.label]));

const regionById = Object.fromEntries(allRegions.map((p) => [p.id, p]));
const programById = Object.fromEntries(programs.map((p) => [p.id, p]));
const recordById = Object.fromEntries(published.map((r) => [r.id, r]));
const projectById = Object.fromEntries(projects.map((p) => [p.id, p]));

// ---- integrity checks ----
const fail = (msg) => { throw new Error(`[research data] ${msg}`); };
const firstDup = (ids) => ids.find((id, i) => ids.indexOf(id) !== i);
for (const [what, ids] of [['record', published.map((r) => r.id)], ['project', projects.map((p) => p.id)], ['program', allRegions.map((p) => p.id)]]) {
  const dup = firstDup(ids); if (dup) fail(`duplicate ${what} id: ${dup}`);
}
for (const r of published) {
  if (!TYPE_LABEL[r.type]) fail(`unsupported public record type "${r.type}": ${r.id}`);
  if (!r.doi || r.url !== `https://doi.org/${r.doi}`) fail(`confirmed record needs a DOI link: ${r.id}`);
}
for (const rel of relationsFile.programRecords) {
  if (!programById[rel.program]) fail(`unknown program in programRecords: ${rel.program}`);
  if (!recordById[rel.record]) fail(`unknown or non-public record in programRecords: ${rel.record}`);
}
for (const rel of relationsFile.projectPrograms) {
  if (!projectById[rel.project]) fail(`unknown project in projectPrograms: ${rel.project}`);
  if (!programById[rel.program]) fail(`unknown program in projectPrograms: ${rel.program}`);
}
for (const rel of relationsFile.projectRecords) {
  if (!projectById[rel.project]) fail(`unknown project in projectRecords: ${rel.project}`);
  if (!recordById[rel.record]) fail(`unknown or non-public record in projectRecords: ${rel.record}`);
}
for (const c of connections) if (!regionById[c.a] || !regionById[c.b]) fail(`unknown program in connection: ${c.a}–${c.b}`);
const STATION_KEYS = ['id', 'anchor', 'short', 'title', 'programs', 'scene'];
for (const st of stations) {
  const extra = Object.keys(st).find((k) => !STATION_KEYS.includes(k));
  if (extra) fail(`station "${st.id}" carries an unexpected field "${extra}": stations hold no project content`);
  for (const id of st.programs) if (!programById[id]) fail(`unknown program in station ${st.id}: ${id}`);
}
for (const [what, ids] of [['station id', stations.map((x) => x.id)], ['station anchor', stations.map((x) => x.anchor)]]) {
  const dup = firstDup(ids); if (dup) fail(`duplicate ${what}: ${dup}`);
}
const anchors = projects.map((p) => p.anchor).filter(Boolean);
for (const a of anchors) if (!stations.some((x) => x.anchor === a)) fail(`project anchor "${a}" has no station`);
if (firstDup(anchors)) fail(`two projects share the twin anchor "${firstDup(anchors)}"`);
for (const p of projects) {
  if (!KIND_LABEL[p.kind]) fail(`unknown project kind: ${p.id}`);
  if (!MATURITY[p.maturity]) fail(`project needs a verified maturity (${Object.keys(MATURITY).join(' | ')}): ${p.id}`);
  if ((p.maturity === 'published') !== (p.kind === 'evidence')) fail(`maturity "published" and kind "evidence" must agree: ${p.id}`);
  const nPrograms = relationsFile.projectPrograms.filter((r) => r.project === p.id).length;
  const nRecords = relationsFile.projectRecords.filter((r) => r.project === p.id).length;
  if (!nPrograms) fail(`project has no program: ${p.id}`);
  // A project may claim published evidence only if a confirmed paper supports it, and vice versa.
  if (p.kind === 'evidence' && (!nRecords || !p.demonstrated)) fail(`evidence project without a confirmed paper: ${p.id}`);
  if (p.kind === 'development' && (nRecords || p.demonstrated)) fail(`development project must not claim results: ${p.id}`);
}

const newestFirst = (a, b) => b.year - a.year || (a.type === b.type ? 0 : a.type === 'journal-article' ? -1 : 1);
const rel = (list, key, id, out) => list.filter((r) => r[key] === id).map((r) => r[out]);

export const getRegion = (id) => regionById[id];
export const getRecord = (id) => recordById[id];
export const getProject = (id) => projectById[id];

// Program ↔ paper
export const recordsForProgram = (id) => rel(relationsFile.programRecords, 'program', id, 'record').map(getRecord).sort(newestFirst);
export const programsForRecord = (id) => rel(relationsFile.programRecords, 'record', id, 'program').map(getRegion);
// Program ↔ project
export const projectsForProgram = (id) => rel(relationsFile.projectPrograms, 'program', id, 'project').map(getProject);
export const programsForProject = (id) => rel(relationsFile.projectPrograms, 'project', id, 'program').map(getRegion);
// Project ↔ paper
export const recordsForProject = (id) => rel(relationsFile.projectRecords, 'project', id, 'record').map(getRecord).sort(newestFirst);
export const projectsForRecord = (id) => rel(relationsFile.projectRecords, 'record', id, 'project').map(getProject);

/** Connections touching a program, phrased from its side. */
export function connectionsFor(programId) {
  return connections
    .filter((c) => c.a === programId || c.b === programId)
    .map((c) => ({ other: regionById[c.a === programId ? c.b : c.a], via: c.via, exploratory: !!c.exploratory }));
}

/** "A. Ovid, A. Albert & A. Alsharef" with the researcher marked. */
export function authorLine(authors, mark = true) {
  if (!authors?.length) return '';
  const fmt = authors.map((a) => (mark && a === 'A. Ovid' ? `<b>${a}</b>` : a));
  return fmt.length === 1 ? fmt[0] : `${fmt.slice(0, -1).join(', ')} & ${fmt.at(-1)}`;
}
/** "16(20), 4137" / "14, 70565–70580" / "pp. 868–877" */
export function locator(r) {
  if (r.type === 'conference-paper') return r.pages ? `pp. ${r.pages}` : '';
  const vol = r.volume ? `${r.volume}${r.issue ? `(${r.issue})` : ''}` : '';
  const loc = r.articleNumber || r.pages || '';
  return [vol, loc].filter(Boolean).join(', ');
}
