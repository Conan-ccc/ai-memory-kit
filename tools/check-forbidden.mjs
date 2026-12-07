#!/usr/bin/env node
// check-forbidden: scan a repository for words that must never be published.
// It scans the working tree (tracked + untracked, not ignored) and file names. With --history it
// also scans every object a push would publish: each unique file version (blob) with its path,
// every commit's message, author and committer, and annotated tag messages.
//
// The word list is private by nature (names, paths, hosts), so keep it OUTSIDE the repository
// and pass it in. A few generic secret/email patterns are built in.
// Hits are reported by place and rule; the matched text itself is masked so the report can be shared.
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
const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const wordsFile = opt('--words') || process.env.AMK_FORBIDDEN_WORDS;
const repo = path.resolve(opt('--repo') || '.');
if (!wordsFile || !fs.existsSync(wordsFile)) { console.error('usage: check-forbidden.mjs --words <private-list.txt> [--history] [--all-refs]'); process.exit(2); }
if (path.resolve(wordsFile).toLowerCase().startsWith(repo.toLowerCase() + path.sep)) console.error('warning: the word list sits inside the repository; keep it outside so it is never committed');

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const rules = [];
for (const line of fs.readFileSync(wordsFile, 'utf8').replace(/^﻿/, '').split(/\r?\n/)) {
	const t = line.trim();
	if (!t || t.startsWith('#')) continue;
	const m = t.match(/^\/(.+)\/([imsuy]*)$/); // "/Users/x" stays plain text: only real flags make a regex
	rules.push({ name: `private list entry ${rules.length + 1}`, re: m ? new RegExp(m[1], m[2]) : new RegExp(escapeRe(t), 'i') });
}
// Generic patterns: secrets and personal contact details that never belong in a public kit.
// Allowed: reserved example domains, GitHub noreply addresses, and the exact co-author address below.
const EMAIL_OK = (s) => /@(example\.(com|org|net)|[a-z0-9.-]+\.example|users\.noreply\.github\.com)$/i.test(s) || /^noreply@anthropic\.com$/i.test(s);
const builtins = [
	{ name: 'email address', re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/, ok: EMAIL_OK },
	{ name: 'chat bot token', re: /\b\d{8,10}:[A-Za-z0-9_-]{35}\b/ },
	{ name: 'GitHub token', re: /\b(gh[pousr]_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{40,})\b/ },
	{ name: 'API key', re: /\b(sk-[A-Za-z0-9_-]{20,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{35}|xox[abp]-[A-Za-z0-9-]{10,})\b/ },
	{ name: 'private key block', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
	{ name: 'Windows user profile path', re: /\b[A-Z]:[\/]+Users[\/]+(?!<|you\b|YOU\b|example\b|Public\b)[^\/\s"'`]+/i },
	{ name: 'UUID (looks like a real session ID)', re: /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i },
];
const all = [...rules, ...builtins].map((r) => ({ ...r, g: new RegExp(r.re.source, r.re.flags + 'g') }));

const gitOpts = { maxBuffer: 1024 * 1024 * 1024 };
const git = (...a) => execFileSync('git', ['-C', repo, '-c', 'core.quotepath=off', ...a], { encoding: 'utf8', ...gitOpts });
const hits = [];
// Replace every match of every rule with a mask, so neither the place nor the excerpt leaks the word.
const maskOrder = [...all.slice(rules.length), ...all.slice(0, rules.length)]; // whole emails/keys first, then private words
const mask = (s) => maskOrder.reduce((acc, r) => acc.replace(r.g, (m) => (r.ok && r.ok(m) ? m : '■'.repeat(Math.min(8, m.length)))), s);
function scanText(where, text) {
	text.split(/\r?\n/).forEach((l, i) => {
		for (const r of all) for (const m of l.matchAll(r.g)) {
			if (r.ok && r.ok(m[0])) continue;
			hits.push({ where: `${mask(where)}:${i + 1}`, rule: r.name, text: mask(l.trim()).slice(0, 160) });
		}
	});
}
const isBinary = (buf) => buf.subarray(0, 8000).includes(0);

// 1. working tree: file names and contents (binary files: name only)
const files = git('ls-files', '-co', '--exclude-standard', '-z').split('\0').filter(Boolean);
for (const f of files) {
	scanText(`[name] ${f}`, f);
	const p = path.join(repo, f);
	if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) continue;
	const buf = fs.readFileSync(p);
	if (!isBinary(buf)) scanText(f, buf.toString('utf8'));
}

// 2. history: every reachable object once. Blobs are scanned whole (merges cannot hide content),
//    commits and annotated tags by their raw text (identities and messages).
let commits = 0, blobs = 0, tags = 0;
if (args.includes('--history') || args.includes('--all-refs')) {
	const refs = args.includes('--all-refs') ? ['--all'] : ['--branches', '--tags', '--remotes'];
	const objs = git('rev-list', '--objects', ...refs).split('\n').filter(Boolean).map((l) => { const i = l.indexOf(' '); return i < 0 ? [l, ''] : [l.slice(0, i), l.slice(i + 1)]; });
	const tagObjs = git('for-each-ref', '--format=%(objecttype) %(objectname)', 'refs/tags').split('\n').filter((l) => l.startsWith('tag ')).map((l) => [l.slice(4), '']);
	const list = [...objs, ...tagObjs];
	const out = execFileSync('git', ['-C', repo, 'cat-file', '--batch'], { input: list.map(([sha]) => sha).join('\n') + '\n', ...gitOpts });
	let pos = 0;
	for (const [sha, p] of list) {
		const nl = out.indexOf(10, pos);
		const [, type, size] = out.subarray(pos, nl).toString('utf8').split(' ');
		const body = out.subarray(nl + 1, nl + 1 + Number(size));
		pos = nl + 1 + Number(size) + 1;
		const short = sha.slice(0, 8);
		if (type === 'commit') { commits++; scanText(`[commit ${short}]`, body.toString('utf8')); }
		else if (type === 'tag') { tags++; scanText(`[tag ${short}]`, body.toString('utf8')); }
		else if (type === 'tree') continue;
		else if (type === 'blob') {
			blobs++;
			if (p) scanText(`[history name ${short}] ${p}`, p);
			if (!isBinary(body)) scanText(`[history ${short}] ${p}`, body.toString('utf8'));
		}
	}
}

const hist = commits ? `, history: ${commits} commits, ${blobs} file versions, ${tags} annotated tags` : '';
console.log(`check-forbidden: ${files.length} files${hist}, ${rules.length} private entries + ${builtins.length} built-in patterns -> ${hits.length} hit(s)`);
for (const h of hits.slice(0, 200)) console.log(`  ${h.where}  [${h.rule}]  ${h.text}`);
if (hits.length > 200) console.log(`  … ${hits.length - 200} more`);
process.exitCode = hits.length ? 1 : 0;
