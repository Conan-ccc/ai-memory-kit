#!/usr/bin/env node
// check-forbidden: scan a repository for words that must never be published.
// It scans the working tree (tracked + untracked, not ignored) and file names. With --history it
// also scans every object a push would publish: each unique file version (blob), every file name in
// every reachable commit tree, every commit's message, author and committer, and annotated tag messages.
//
// The word list is private by nature (names, paths, hosts), so keep it OUTSIDE the repository
// and pass it in. A few generic secret/email patterns are built in.
// Hits are reported by place, line and rule only (no content; matched words in file names are masked).
//
// Usage: node tools/check-forbidden.mjs --words <private-list.txt> [--history] [--all-refs] [--repo <dir>]
//   word list: one entry per line; "# ..." comments; plain text = case-insensitive substring;
//              /regex/flags = regular expression (flags from i m s u y)
//   --history   also scan objects reachable from branches, tags and remotes (what a push publishes)
//   --all-refs  scan objects reachable from every ref, including tool-private refs
// Exit code: 0 = nothing found, 1 = hits found, 2 = usage error.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const args = process.argv.slice(2);
const opt = (n) => { const eq = args.find((x) => x.startsWith(n + '=')); if (eq) return eq.slice(n.length + 1); const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const wordsFile = opt('--words') || process.env.AMK_FORBIDDEN_WORDS;
const repo = path.resolve(opt('--repo') || '.');
if (!wordsFile || !fs.existsSync(wordsFile)) { console.error('usage: check-forbidden.mjs --words <private-list.txt> [--history] [--all-refs]'); process.exit(2); }
if (path.resolve(wordsFile).toLowerCase().startsWith(repo.toLowerCase() + path.sep)) console.error('warning: the word list sits inside the repository; keep it outside so it is never committed');

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const rules = [];
fs.readFileSync(wordsFile, 'utf8').replace(/^﻿/, '').split(/\r?\n/).forEach((line, n) => {
	const t = line.trim();
	if (!t || t.startsWith('#')) return;
	const m = t.match(/^\/(.+)\/([imsuy]*)$/); // "/Users/x" stays plain text: only real flags make a regex
	let re;
	try { re = m ? new RegExp(m[1], m[2]) : new RegExp(escapeRe(t), 'i'); }
	catch { console.error(`word list line ${n + 1}: invalid regular expression (entry not shown)`); process.exit(2); } // never echo the entry
	rules.push({ name: `private list entry ${rules.length + 1}`, re });
});
// Generic patterns: secrets and personal contact details that never belong in a public kit.
// Allowed: reserved example domains, GitHub noreply addresses, and the exact co-author address below.
const EMAIL_OK = (s) => /@(example\.(com|org|net)|[a-z0-9.-]+\.example|users\.noreply\.github\.com)$/i.test(s) || /^noreply@anthropic\.com$/i.test(s);
const builtins = [
	{ name: 'email address', re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/, ok: EMAIL_OK },
	{ name: 'chat bot token', re: /\b\d{8,10}:[A-Za-z0-9_-]{35}\b/ },
	{ name: 'GitHub token', re: /\b(gh[pousr]_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{40,})\b/ },
	{ name: 'API key', re: /\b(sk-[A-Za-z0-9_-]{20,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{35}|xox[abp]-[A-Za-z0-9-]{10,})\b/ },
	{ name: 'private key block', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
	{ name: 'Windows user profile path', re: /\b[A-Z]:[\\/]+Users[\\/]+(?!<|you\b|YOU\b|example\b|Public\b)[^\\/\s"'`]+/i },
	{ name: 'UUID (looks like a real session ID)', re: /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i },
];
const all = [...rules, ...builtins].map((r) => ({ ...r, g: new RegExp(r.re.source, r.re.flags + 'g') }));

const gitOpts = { maxBuffer: 1024 * 1024 * 1024 };
const git = (...a) => execFileSync('git', ['-C', repo, '-c', 'core.quotepath=off', ...a], { encoding: 'utf8', ...gitOpts });
const hits = [];
// The report never shows file content: only place, line number and rule. A file name in the place is
// masked on the raw name itself (spans of every rule match, merged, become ■) before any prefix is added,
// so anchored patterns are masked too and the scan log can be shared.
function maskName(s) {
	const spans = [];
	for (const r of all) for (const m of s.matchAll(r.g)) if (!(r.ok && r.ok(m[0])) && m[0].length) spans.push([m.index, m.index + m[0].length]);
	if (!spans.length) return s;
	// spans are UTF-16 code-unit indexes (like m.index): merge them and slice the string with the same indexes
	spans.sort((x, y) => x[0] - y[0]);
	const merged = [];
	for (const [a, b] of spans) { const last = merged.at(-1); if (last && a <= last[1]) last[1] = Math.max(last[1], b); else merged.push([a, b]); }
	let out = '', at = 0;
	for (const [a, b] of merged) { out += s.slice(at, a) + '■'.repeat(Math.max(1, [...s.slice(a, b)].length)); at = b; }
	return out + s.slice(at);
}
// scanText(label, text, name): label is a fixed tag like "[commit 1a2b3c4d]"; name (optional) is a raw path, masked here.
function scanText(label, text, name = '') {
	const where = name ? `${label}${label ? ' ' : ''}${maskName(name)}` : label;
	text.split(/\r?\n/).forEach((l, i) => {
		for (const r of all) for (const m of l.matchAll(r.g)) {
			if (r.ok && r.ok(m[0])) continue;
			hits.push({ where: `${where}:${i + 1}`, rule: r.name });
		}
	});
}
// Text decoding: UTF-16 files (common on Windows) contain NUL bytes but are text, so check the BOM first.
function decodeText(buf) {
	if (buf[0] === 0xff && buf[1] === 0xfe) return new TextDecoder('utf-16le').decode(buf.subarray(2));
	if (buf[0] === 0xfe && buf[1] === 0xff) return new TextDecoder('utf-16be').decode(buf.subarray(2));
	if (buf.subarray(0, 8000).includes(0)) return null; // binary
	return buf.toString('utf8');
}

// 1. working tree: file names and contents (binary files: name only)
const files = git('ls-files', '-co', '--exclude-standard', '-z').split('\0').filter(Boolean);
for (const f of files) {
	scanText('[name]', f, f);
	const p = path.join(repo, f);
	if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) continue;
	const text = decodeText(fs.readFileSync(p));
	if (text !== null) scanText('', text, f);
}

// 2. history: every reachable object once, by object ID. Blobs are scanned whole (merges cannot hide
//    content), commits and annotated tags by their raw text (identities and messages). File names are
//    collected separately from every reachable commit's full tree, because one blob can have had many names.
const history = args.includes('--history') || args.includes('--all-refs');
let commits = 0, blobs = 0, tags = 0, names = 0;
if (history) {
	const refs = args.includes('--all-refs') ? ['--all'] : ['--branches', '--tags', '--remotes'];
	const ids = new Set(git('rev-list', '--objects', ...refs).split('\n').filter(Boolean).map((l) => l.split(' ')[0]));
	for (const l of git('for-each-ref', '--format=%(objecttype) %(objectname)', ...(args.includes('--all-refs') ? [] : ['refs/tags'])).split('\n')) if (l.startsWith('tag ')) ids.add(l.slice(4));
	const list = [...ids];
	const out = list.length ? execFileSync('git', ['-C', repo, 'cat-file', '--batch'], { input: list.join('\n') + '\n', ...gitOpts }) : Buffer.alloc(0);
	const roots = []; // commits and trees that tags point at directly
	let pos = 0;
	for (const sha of list) {
		const nl = out.indexOf(10, pos);
		const [, type, size] = out.subarray(pos, nl).toString('utf8').split(' ');
		if (type === 'missing' || size === undefined) { pos = nl + 1; continue; }
		const body = out.subarray(nl + 1, nl + 1 + Number(size));
		pos = nl + 1 + Number(size) + 1;
		const short = sha.slice(0, 8);
		if (type === 'commit') { commits++; roots.push(sha); scanText(`[commit ${short}]`, body.toString('utf8')); }
		else if (type === 'tag') {
			tags++;
			const t = body.toString('utf8');
			scanText(`[tag ${short}]`, t);
			const target = t.match(/^object ([0-9a-f]+)\ntype tree$/m);
			if (target) roots.push(target[1]); // a tag on a bare tree: its paths are listed too
		}
		else if (type === 'blob') { blobs++; const text = decodeText(body); if (text !== null) scanText(`[history blob ${short}]`, text); }
	}
	// refs (lightweight or annotated tags, branches) whose final target is a tree, not a commit
	const refNames = git('for-each-ref', '--format=%(refname)', ...(args.includes('--all-refs') ? [] : ['refs/heads', 'refs/tags', 'refs/remotes'])).split('\n').filter(Boolean);
	for (const ref of refNames) {
		let type = '';
		try { type = git('cat-file', '-t', `${ref}^{}`).trim(); } catch { continue; }
		if (type === 'tree') roots.push(git('rev-parse', `${ref}^{}`).trim());
	}
	// every path that ever existed in any reachable commit or tagged tree
	const paths = new Set();
	for (const c of roots) for (const p of git('ls-tree', '-r', '-z', '--name-only', '--full-tree', c).split('\0')) if (p) paths.add(p);
	names = paths.size;
	for (const p of paths) scanText('[history name]', p, p);
}

const hist = history ? `, history: ${commits} commits, ${blobs} file versions, ${names} file names, ${tags} annotated tags` : '';
console.log(`check-forbidden: ${files.length} files${hist}, ${rules.length} private entries + ${builtins.length} built-in patterns -> ${hits.length} hit(s)`);
for (const h of hits.slice(0, 200)) console.log(`  ${h.where}  [${h.rule}]`);
if (hits.length > 200) console.log(`  … ${hits.length - 200} more`);
process.exitCode = hits.length ? 1 : 0;
