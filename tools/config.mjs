// Shared config loader for the Node tools. The Python search tool reads the same JSON file.
// Lookup order: --config <file> > $AMK_CONFIG > ./memory-kit.config.json > <repo>/memory-kit.config.json > built-in defaults.
// Vault path: --vault <dir> > $AMK_VAULT > "vault" in the config (relative to the config file's folder).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const DEFAULTS = {
	vault: '.',
	areas: { inbox: '09_Inbox', worklog: '10_Worklog', shared: '11_Shared' },
	generatedDirs: ['00_Home', '01_Projects', '03_Memory', '_System'],
	templatesDir: '_System/Templates',
	lint: { rulesSince: '1970-01-01', staleDays: 3, handoffCloseDays: 14, worklogMetaLabel: 'session · model · effort', closedStatuses: ['done', 'rejected', 'merged'] },
};

const fail = (msg) => { console.error(msg); process.exit(2); };
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function loadConfig({ configPath, vaultPath } = {}) {
	// An explicitly named config (--config or AMK_CONFIG) must exist: falling back silently would check another vault.
	const explicit = configPath || process.env.AMK_CONFIG;
	if (explicit && !fs.existsSync(explicit)) fail(`config not found: ${explicit}`);
	const file = explicit || [path.resolve('memory-kit.config.json'), path.join(repoRoot, 'memory-kit.config.json')].find((c) => fs.existsSync(c));
	const raw = file ? JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, '')) : {};
	const config = { ...DEFAULTS, ...raw, areas: { ...DEFAULTS.areas, ...raw.areas }, lint: { ...DEFAULTS.lint, ...raw.lint } };
	const base = file ? path.dirname(path.resolve(file)) : process.cwd();
	const vault = path.resolve(vaultPath || process.env.AMK_VAULT || path.resolve(base, config.vault));
	if (!fs.existsSync(vault)) fail(`vault not found: ${vault}`);
	if (!fs.statSync(vault).isDirectory()) fail(`vault is not a folder: ${vault}`);
	return { config, vault, configFile: file || null };
}
