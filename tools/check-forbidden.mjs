#!/usr/bin/env node
// check-forbidden: scan a repository for words that must never be published.
// It scans the working tree (tracked + untracked, not ignored), file names, and with --history
// every commit's message, author, committer and patch.
//
// The word list is private by nature (names, paths, hosts), so keep it OUTSIDE the repository
// and pass it in. A few generic secret/email patterns are built in.
//
// Usage: node tools/check-forbidden.mjs --words <private-list.txt> [--history] [--all-refs] [--repo <dir>]
//   word list: one entry per line; "# ..." comments; plain text = case-insensitive substring;
//              /regex/flags = regular expression
//   --history   also scan commits reachable from branches, tags and remotes (what a push publishes)
//   --all-refs  scan commits reachable from every ref, including tool-private refs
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
const EMAIL_OK = /@(example\.(com|org)|users\.noreply\.github\.com|anthropic\.com|local)$/i;
const builtins = [
	{ name: 'email address', re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/, ok: (s) => EMAIL_OK.test(s) },
	{ name: 'chat bot token', re: /\b\d{8,10}:[A-Za-z0-9_-]{35}\b/ },
	{ name: 'GitHub token', re: /\b(gh[pousr]_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{40,})\b/ },
	{ name: 'API key', re: /\b(sk-[A-Za-z0-9_-]{20,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{35}|xox[abp]-[A-Za-z0-9-]{10,})\b/ },
	{ name: 'private key block', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
	{ name: 'Windows user profile path', re: /\b[A-Z]:[\\/]+Users[\\/]+(?!<|you\b|YOU\b|example\b|Public\b)[^\\/\s"'`]+/i },
	{ name: 'UUID (looks like a real session ID)', re: /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i },
];
const all = [...rules, ...builtins];

const git = (...a) => execFileSync('git', ['-C', repo, '-c', 'core.quotepath=off', ...a], { encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 });
const hits = [];
function scanText(where, text) {
	const lines = text.split(/\r?\n/);
	lines.forEach((l, i) => {
		for (const r of all) {
			const g = new RegExp(r.re.source, r.re.flags.includes('g') ? r.re.flags : r.re.flags + 'g');
			for (const m of l.matchAll(g)) if (!r.ok || !r.ok(m[0])) hits.push({ where: `${where}:${i + 1}`, rule: r.name, text: l.trim().slice(0, 160) });
		}
	});
}

// 1. working tree: file names and contents (binary files: name only)
const files = git('ls-files', '-co', '--exclude-standard', '-z').split('\0').filter(Boolean);
for (const f of files) {
	scanText(`[name] ${f}`, f);
	const p = path.join(repo, f);
	if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) continue;
	const buf = fs.readFileSync(p);
	if (buf.subarray(0, 8000).includes(0)) continue;
	scanText(f, buf.toString('utf8'));
}

// 2. history: messages, identities and full patches of every published commit
let commits = 0;
if (args.includes('--history') || args.includes('--all-refs')) {
	const refs = args.includes('--all-refs') ? ['--all'] : ['--branches', '--tags', '--remotes'];
	const revs = git('rev-list', ...refs).split('\n').filter(Boolean);
	commits = revs.length;
	for (const c of revs) {
		const short = c.slice(0, 8);
		scanText(`[commit ${short} meta]`, git('show', '-s', '--format=%an <%ae>%n%cn <%ce>%n%B', c));
		scanText(`[commit ${short} patch]`, git('show', '--format=', '--patch', '--no-color', '--no-ext-diff', '--text', c));
	}
}

console.log(`check-forbidden: ${files.length} files${commits ? `, ${commits} commits` : ''}, ${rules.length} private entries + ${builtins.length} built-in patterns -> ${hits.length} hit(s)`);
for (const h of hits.slice(0, 200)) console.log(`  ${h.where}  [${h.rule}]  ${h.text}`);
if (hits.length > 200) console.log(`  … ${hits.length - 200} more`);
process.exitCode = hits.length ? 1 : 0;
