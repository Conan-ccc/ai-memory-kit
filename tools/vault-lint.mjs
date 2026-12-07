#!/usr/bin/env node
// vault-lint: read-only hygiene check for the writable areas of a shared agent memory vault.
// It never modifies a file. It reports frontmatter problems, missing provenance fields,
// inbox notes that stay "new" too long and handoffs nobody closed.
//
// Usage: node tools/vault-lint.mjs [--vault <dir>] [--config <file>] [--json] [--stale-days N] [--today YYYY-MM-DD] [--strict]
//   --today   pretend today is this date (reproducible output for examples and CI)
//   --strict  exit with code 1 when errors are found (default: always exit 0, it is a report)
import fs from 'node:fs';
import path from 'node:path';
import { loadConfig } from './config.mjs';

const args = process.argv.slice(2);
// accepts "--name value" and "--name=value"
const opt = (name) => { const eq = args.find((x) => x.startsWith(name + '=')); if (eq) return eq.slice(name.length + 1); const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const { config: C, vault: V } = loadConfig({ configPath: opt('--config'), vaultPath: opt('--vault') });
const L = C.lint;
const asJson = args.includes('--json');
const strict = args.includes('--strict');
const staleDays = Number(opt('--stale-days')) || L.staleDays;
const AREAS = [C.areas.inbox, C.areas.worklog, C.areas.shared];

const missingAreas = AREAS.filter((a) => !fs.existsSync(path.join(V, a)));
if (missingAreas.length === AREAS.length) console.error(`warning: none of the writable areas (${AREAS.join(', ')}) exist in ${V}. Wrong vault, or area names differ from the config?`);

const pad = (n) => String(n).padStart(2, '0');
const localDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = opt('--today') || localDay(new Date());

// Folders that start with a dot (.work, .trash ...) hold raw material, not notes: skip them.
// Sync-conflict copies (Syncthing ".sync-conflict-", Dropbox "conflicted copy") are reported once and not parsed twice.
const conflicts = [];
const isConflict = (name) => /\.sync-conflict-|conflicted copy/i.test(name);
const walk = (d) => !fs.existsSync(d) ? [] : fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => {
	if (e.isDirectory()) return e.name.startsWith('.') ? [] : walk(path.join(d, e.name));
	if (!e.name.endsWith('.md')) return [];
	if (isConflict(e.name)) { conflicts.push(path.join(d, e.name)); return []; }
	return [path.join(d, e.name)];
});

const issues = [];
const rel = (f) => path.relative(V, f).replace(/\\/g, '/');
const add = (level, file, rule, detail = '') => issues.push({ level, file: rel(file), rule, detail });
const unquote = (v) => String(v ?? '').trim().replace(/\s+#.*$/, '').replace(/^"(.*)"$/, '$1').replace(/^'(.*)'$/, '$1');
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// A worklog entry must say who wrote it: a bullet "- session · model · effort: <id> · <model> · <effort>"
// with all three values filled, or a bullet that is just three non-empty "·"-separated parts
// (what automated runners usually write). Mentioning the label in prose does not count.
const LABEL_LINE = new RegExp(`^\\s*-\\s+${escapeRe(L.worklogMetaLabel)}\\s*:(.*)$`, 'i');
const threeParts = (v) => { const p = v.split('·').map((x) => x.trim()); return p.length >= 3 && p.every(Boolean); };
const hasMeta = (entry) => entry.split('\n').some((l) => {
	const m = l.match(LABEL_LINE);
	if (m) return threeParts(m[1]);
	const b = l.match(/^\s*-\s+(.*)$/);
	const norm = (x) => x.replace(/\s*·\s*/g, '·').replace(/\s+/g, ' ').trim().toLowerCase(); // spacing around · does not matter
	if (!b || norm(b[1]) === norm(L.worklogMetaLabel)) return false; // the bare label is not a value
	return !b[1].includes(':') && threeParts(b[1]);
});

function parseFrontmatter(f, text) {
	const m = text.match(/^---\n([\s\S]*?)\n---(\n|$)/);
	if (!m) return null;
	const fm = {};
	let key = null;
	for (const l of m[1].split('\n')) {
		if (/^\t/.test(l)) add('error', f, 'yaml-tab-indent', l.trim().slice(0, 60));
		const kv = l.match(/^([A-Za-z_][\w .-]*):\s?(.*)$/);
		if (kv) { key = kv[1]; fm[key] = kv[2]; }
		else if (key && /^\s+-\s/.test(l)) fm[key] = (Array.isArray(fm[key]) ? fm[key] : []).concat(l.replace(/^\s+-\s+/, ''));
		const val = kv ? kv[2] : (l.match(/^\s+-\s+(.*)$/) || [])[1];
		if (val && /^\[\[/.test(val.trim())) add('error', f, 'yaml-wikilink-unquoted', l.trim().slice(0, 80));
	}
	return fm;
}

const inbox = [];
let checked = 0;
for (const area of AREAS) for (const f of walk(path.join(V, area))) {
	if (/[\\/]README\.md$/i.test(f)) continue;
	checked++;
	const t = fs.readFileSync(f, 'utf8').replace(/^﻿/, '').replace(/\r\n/g, '\n');
	const fm = parseFrontmatter(f, t);
	if (!fm) {
		if (/\n---\n[\s\S]*?\n---\n/.test(t.slice(0, 600))) add('error', f, 'frontmatter-not-first-line', 'something sits above the opening ---, so the properties are not read');
		else if (area !== C.areas.worklog) add('warn', f, 'no-frontmatter');
		continue;
	}
	if (fm.description !== undefined) {
		const d = String(fm.description).trim();
		if (d && !/^["']/.test(d) && /(: | #)/.test(d)) add('error', f, 'description-unquoted', 'YAML cuts the description at ": " or " #"');
	}
	const tags = Array.isArray(fm.tags) ? fm.tags : String(fm.tags || '').replace(/^\[|\]$/g, '').split(',');
	for (const tg of tags.map(unquote).filter(Boolean)) if (/^\d+$/.test(tg)) add('error', f, 'numeric-tag', tg);

	const created = unquote(fm.created || fm.updated || '').slice(0, 10) || path.basename(f).slice(0, 10);
	// Notes written before the rules existed only get "info", so an old vault is not flooded with warnings.
	const fresh = created >= L.rulesSince;
	if (area !== C.areas.worklog) {
		if (!unquote(fm.description)) add(fresh ? 'warn' : 'info', f, 'missing-description');
		if (unquote(fm.agent || fm.author)) for (const k of ['model', 'effort', 'session']) if (!unquote(fm[k])) add(fresh ? 'warn' : 'info', f, 'missing-' + k);
	}
	// A recorded time more than 10 minutes after the file's own modification time was guessed, not read from a clock.
	const mt = fs.statSync(f).mtime;
	const cr = unquote(fm.created || '').match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2})/);
	if (cr && cr[1] === localDay(mt) && (+cr[2]) * 60 + (+cr[3]) > mt.getHours() * 60 + mt.getMinutes() + 10) add('warn', f, 'future-time', `created ${cr[2]}:${cr[3]} > file modified ${pad(mt.getHours())}:${pad(mt.getMinutes())}`);
	if (area === C.areas.inbox) {
		const n = { file: rel(f), kind: unquote(fm.kind), to: unquote(fm.to), status: unquote(fm.status), created };
		if (!n.status) add('warn', f, 'inbox-no-status');
		if (!n.kind) add('warn', f, 'inbox-no-kind');
		inbox.push(n);
	}
}

// Worklogs: one file per day, many "## HH:mm title" entries appended by different sessions.
for (const f of walk(path.join(V, C.areas.worklog))) {
	const day = path.basename(f).slice(0, 10);
	const t = fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
	const mt = fs.statSync(f).mtime;
	for (const p of t.split(/\n(?=## )/).filter((x) => x.startsWith('## '))) {
		const h = p.split('\n')[0];
		const hm = h.match(/^## (\d{2}):(\d{2})/);
		if (hm && day === localDay(mt) && (+hm[1]) * 60 + (+hm[2]) > mt.getHours() * 60 + mt.getMinutes() + 10) add('warn', f, 'future-time', h.slice(0, 60));
		if (day >= L.rulesSince && !hasMeta(p)) add('warn', f, 'worklog-missing-meta', h.slice(0, 60));
	}
}

const age = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d) ? Math.round((Date.parse(today) - Date.parse(d)) / 864e5) : null;
const stale = inbox.filter((n) => n.status === 'new' && n.kind !== 'handoff' && age(n.created) !== null && age(n.created) > staleDays);
const handoffs = inbox.filter((n) => n.kind === 'handoff' && !L.closedStatuses.includes(n.status));
for (const n of stale) issues.push({ level: 'warn', file: n.file, rule: 'inbox-stale-new', detail: `new for ${age(n.created)} days (waiting for the merge step)` });
for (const n of handoffs) {
	const a = age(n.created);
	issues.push(a !== null && a > L.handoffCloseDays
		? { level: 'warn', file: n.file, rule: 'handoff-close-candidate', detail: `to: ${n.to || '?'} · open ${a} days (close it if done; if work continues, link a new note and close this one)` }
		: { level: a !== null && a > staleDays ? 'warn' : 'info', file: n.file, rule: 'handoff-open', detail: `to: ${n.to || '?'} · ${a ?? '?'} days · status ${n.status || '?'}` });
}
for (const f of conflicts) add('warn', f, 'sync-conflict-copy', 'compare with the original, merge or delete (content not checked)');

const count = (lv) => issues.filter((i) => i.level === lv).length;
const result = {
	vault: V, today, files: checked, errors: count('error'), warnings: count('warn'), info: count('info'),
	inbox: { total: inbox.length, new: inbox.filter((n) => n.status === 'new').length, stale_new: stale.length, open_handoffs: handoffs.length },
	issues,
};
if (asJson) console.log(JSON.stringify(result, null, 2));
else {
	console.log(`vault-lint ${today} · ${checked} files · errors ${result.errors} · warnings ${result.warnings} · info ${result.info}`);
	console.log(`inbox ${result.inbox.total}: new ${result.inbox.new} · new for more than ${staleDays} days ${result.inbox.stale_new} · open handoffs ${result.inbox.open_handoffs}`);
	for (const lv of ['error', 'warn', 'info']) {
		const xs = issues.filter((i) => i.level === lv);
		if (!xs.length) continue;
		console.log(`\n[${lv}]`);
		const byRule = xs.reduce((a, i) => ((a[i.rule] ||= []).push(i), a), {});
		const cap = lv === 'info' ? 5 : 20;
		for (const [rule, rs] of Object.entries(byRule)) {
			console.log(`- ${rule} (${rs.length})`);
			for (const r of rs.slice(0, cap)) console.log(`    ${r.file}${r.detail ? ` — ${r.detail}` : ''}`);
			if (rs.length > cap) console.log(`    … ${rs.length - cap} more`);
		}
	}
}
process.exitCode = strict && result.errors ? 1 : 0;
