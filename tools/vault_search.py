#!/usr/bin/env python3
"""vault-search: local search over a shared agent memory vault.

Keyword search uses SQLite FTS5 with the trigram tokenizer (works for Korean, Japanese,
Chinese and English without a word splitter). Two-letter words, which trigram cannot match,
are found with a plain substring scan. Optional semantic search: install `fastembed` and
`numpy`, then index with --semantic; results of both are merged with reciprocal rank fusion.
Everything runs locally. Only the Python standard library is required.

  python tools/vault_search.py index [--semantic|--keyword]   index new or changed notes, drop deleted ones
  python tools/vault_search.py search "query" [--top 5] [--json] [--scope general|all|<name>]
  python tools/vault_search.py status
  python tools/vault_search.py "query"    (same as search)

Config: --config <file> > $AMK_CONFIG > ./memory-kit.config.json > <repo>/memory-kit.config.json.
Vault:  --vault <dir>   > $AMK_VAULT  > "vault" in the config (relative to the config file).
"""
import argparse, hashlib, json, os, re, sqlite3, sys, time
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
CHUNK = 900  # characters per chunk
RRF_K = 60
DEFAULT_SEARCH = {
    'db': '.vault-search/index.db',
    'skipDirs': ['.obsidian', '.trash', '.git', 'node_modules', 'data'],
    'downrank': [],
    'downrankFactor': 0.6,
    'scopes': {},
    'keepInGeneral': [],
    'model': 'sentence-transformers/paraphrase-multilingual-mpnet-base-v2',
}


def load_config(config_path=None, vault_path=None):
    # An explicitly named config (--config or AMK_CONFIG) must exist: a silent fallback would search another vault.
    explicit = config_path or os.environ.get('AMK_CONFIG')
    if explicit and not Path(explicit).exists():
        die(f'config not found: {explicit}')
    file = Path(explicit) if explicit else next((c for c in (Path.cwd() / 'memory-kit.config.json', REPO / 'memory-kit.config.json') if c.exists()), None)
    raw = json.loads(file.read_text(encoding='utf-8-sig')) if file else {}
    base = file.resolve().parent if file else Path.cwd()
    vault = Path(vault_path or os.environ.get('AMK_VAULT') or (base / raw.get('vault', '.'))).resolve()
    search = {**DEFAULT_SEARCH, **raw.get('search', {})}
    db = Path(os.environ['AMK_SEARCH_DB']) if os.environ.get('AMK_SEARCH_DB') else Path(search['db'])
    if not db.is_absolute():
        db = vault / db  # the index lives inside the vault, in a dot folder the vault ignores
    return vault, search, db


def die(msg):
    # usage and setup errors exit with 2, like vault-lint
    print(msg, file=sys.stderr, flush=True)
    sys.exit(2)


def log(*a):
    print(*a, file=sys.stderr, flush=True)


def is_link_or_junction(p):
    if os.path.islink(p):
        return True
    try:
        return bool(os.stat(p, follow_symlinks=False).st_file_attributes & 0x400)  # Windows reparse point
    except (OSError, AttributeError):
        return False


def note_files(vault, skip):
    for dp, dns, fns in os.walk(vault):
        dns[:] = [d for d in dns if d not in skip and not d.startswith('.') and not is_link_or_junction(os.path.join(dp, d))]
        for f in fns:
            p = Path(dp) / f
            # file links can point outside the vault (private notes): never index them
            if f.endswith('.md') and not is_link_or_junction(p):
                yield p


def split_front(text):
    m = re.match(r'^---\r?\n(.*?)\r?\n---\r?\n?', text, re.S)
    if not m:
        return {}, text
    fm = {}
    for line in m.group(1).splitlines():
        kv = re.match(r'^([A-Za-z_][\w .-]*):\s*(.*)$', line)
        if kv:
            fm[kv.group(1)] = re.sub(r'\s+#.*$', '', kv.group(2)).strip().strip('"').strip("'")
    return fm, text[m.end():]


def chunks(title, desc, body):
    # Split at headings, then by CHUNK characters. Each chunk starts with the note title and
    # description so a chunk still makes sense on its own.
    head = f'{title}. {desc}'.strip()
    parts, cur = [], ''
    for block in re.split(r'\n(?=#{1,4} )', body):
        block = block.strip()
        if not block:
            continue
        while len(block) > CHUNK:
            cut = block.rfind('\n', 0, CHUNK)
            cut = cut if cut > CHUNK // 2 else CHUNK
            parts.append(block[:cut]); block = block[cut:].strip()
        if len(cur) + len(block) < CHUNK:
            cur = (cur + '\n' + block).strip()
        else:
            if cur:
                parts.append(cur)
            cur = block
    if cur:
        parts.append(cur)
    return [f'{head}\n{p}'.strip() for p in (parts or [''])]


def connect(db):
    db.parent.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(db)
    con.execute('CREATE TABLE IF NOT EXISTS files(rel TEXT PRIMARY KEY, hash TEXT, title TEXT, descr TEXT)')
    con.execute('CREATE TABLE IF NOT EXISTS chunks(id INTEGER PRIMARY KEY, rel TEXT, text TEXT, vec BLOB)')
    con.execute('CREATE INDEX IF NOT EXISTS ix_chunks_rel ON chunks(rel)')
    con.execute('CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, v TEXT)')
    try:
        con.execute("CREATE VIRTUAL TABLE IF NOT EXISTS fts USING fts5(text, rel UNINDEXED, tokenize='trigram')")
    except sqlite3.OperationalError as e:
        sys.exit(f'SQLite error: {e}\nvault-search needs an SQLite build with FTS5 and the trigram tokenizer (SQLite 3.34+; this Python links {sqlite3.sqlite_version}). python.org builds of Python 3.10+ have it.')
    return con


def get_meta(con, k, default=None):
    row = con.execute('SELECT v FROM meta WHERE k=?', (k,)).fetchone()
    return row[0] if row else default


_model = None


def embed(texts, model_name, query=False):
    global _model
    import numpy as np
    if _model is None:
        os.environ.setdefault('HF_HUB_DISABLE_TELEMETRY', '1')
        from fastembed import TextEmbedding
        _model = TextEmbedding(model_name)
    if 'e5' in model_name.lower():  # e5 models expect these prefixes
        texts = [('query: ' if query else 'passage: ') + t for t in texts]
    v = np.array(list(_model.embed(texts, batch_size=32)), dtype='float32')
    return v / (np.linalg.norm(v, axis=1, keepdims=True) + 1e-9)


def cmd_index(a, vault, cfg, db):
    t0 = time.time()
    con = connect(db)
    old = get_meta(con, 'model', '')
    # --semantic switches on embeddings, --keyword switches them off; otherwise keep the mode the index already has
    model_name = cfg['model'] if a.semantic else ('' if a.keyword else old)
    if old != model_name and con.execute('SELECT COUNT(*) FROM files').fetchone()[0]:
        log(f'index mode changed ({old or "keyword"} -> {model_name or "keyword"}): rebuilding from scratch')
        for t in ('chunks', 'fts', 'files'):
            con.execute(f'DELETE FROM {t}')
    con.execute("INSERT OR REPLACE INTO meta VALUES('model', ?)", (model_name,))
    known = dict(con.execute('SELECT rel, hash FROM files'))
    seen, todo = set(), []
    for p in note_files(vault, set(cfg['skipDirs'])):
        rel = p.relative_to(vault).as_posix()
        seen.add(rel)
        raw = p.read_bytes()
        h = hashlib.sha1(raw).hexdigest()
        if known.get(rel) != h:
            todo.append((rel, p, raw, h))
    gone = [k for k in known if k not in seen]
    for k in gone:
        for t in ('chunks', 'fts', 'files'):
            con.execute(f'DELETE FROM {t} WHERE rel=?', (k,))
    log(f'index: {len(todo)} new or changed, {len(gone)} removed')
    batch = []

    def flush():
        if not batch:
            return
        vecs = embed([b[1] for b in batch], model_name) if model_name else [None] * len(batch)
        for (rel, text), v in zip(batch, vecs):
            con.execute('INSERT INTO chunks(rel, text, vec) VALUES(?,?,?)', (rel, text, v.tobytes() if v is not None else None))
            con.execute('INSERT INTO fts(text, rel) VALUES(?,?)', (text, rel))
        batch.clear()

    for rel, p, raw, h in todo:
        fm, body = split_front(raw.decode('utf-8', 'replace').lstrip('﻿').replace('\r\n', '\n'))
        title = fm.get('title') or p.stem
        desc = fm.get('description', '')
        con.execute('DELETE FROM chunks WHERE rel=?', (rel,)); con.execute('DELETE FROM fts WHERE rel=?', (rel,))
        if desc:  # a separate title+description chunk keeps well-described summary notes from drowning in long logs
            batch.append((rel, f'{title}. {desc}'))
        batch.extend((rel, c) for c in chunks(title, desc, body))
        if len(batch) >= 256:
            flush()
        con.execute('INSERT OR REPLACE INTO files VALUES(?,?,?,?)', (rel, h, title, desc))
    flush()
    con.execute("INSERT OR REPLACE INTO meta VALUES('indexed_at', ?)", (time.strftime('%Y-%m-%d %H:%M'),))
    con.execute("INSERT OR REPLACE INTO meta VALUES('vault', ?)", (str(vault),))
    con.commit()
    n = con.execute('SELECT COUNT(*) FROM files').fetchone()[0]; c = con.execute('SELECT COUNT(*) FROM chunks').fetchone()[0]
    log(f'done: {n} notes, {c} chunks, {time.time() - t0:.1f}s')


def in_scope(rel, scope, cfg):
    scopes = cfg['scopes']
    if scope == 'all':
        return True
    if scope in scopes:
        return any(rel.startswith(px) for px in scopes[scope])
    # general: notes inside a named scope stay out unless listed in keepInGeneral (hubs, indexes)
    inside = any(rel.startswith(px) for pxs in scopes.values() for px in pxs)
    return not inside or rel in cfg['keepInGeneral']


def search(q, cfg, db, top=5, scope='general'):
    con = connect(db)
    meta = {r[0]: r[1:] for r in con.execute('SELECT rel, title, descr FROM files')}
    allowed = {rel for rel in meta if in_scope(rel, scope, cfg)}
    best = {}  # rel -> {'vec': (rank, chunk_id), 'kw': (rank, text)}

    model_name = get_meta(con, 'model', '')
    if model_name and not os.environ.get('AMK_NO_VEC'):
        import numpy as np
        rows = [r for r in con.execute('SELECT id, rel, vec FROM chunks WHERE vec IS NOT NULL') if r[1] in allowed]
        if rows:
            M = np.frombuffer(b''.join(r[2] for r in rows), dtype='float32').reshape(len(rows), -1)
            sims = M @ embed([q], model_name, query=True)[0]
            for rank, i in enumerate(np.argsort(-sims)[:80]):
                rel = rows[i][1]
                best.setdefault(rel, {}).setdefault('vec', (rank, rows[i][0]))

    # Keyword: trigram matches words of 3+ characters; 2-character words fall back to a substring scan.
    words = [w for w in re.findall(r'\w+', q) if len(w) >= 2]
    long_w = [w for w in words if len(w) >= 3]
    short_w = [w for w in words if len(w) == 2]
    # No LIMIT in SQL: the scope filter must run before the cut-off, or other scopes could fill it.
    # The cursors are read lazily and stop as soon as 80 notes in scope are found.
    def keyword_rows():
        if long_w:
            expr = ' OR '.join('"' + w.replace('"', '') + '"' for w in long_w)
            try:
                yield from con.execute('SELECT rel, text FROM fts WHERE fts MATCH ? ORDER BY bm25(fts)', (expr,))
            except sqlite3.OperationalError:
                pass
        if short_w:
            cond = ' OR '.join('text LIKE ?' for _ in short_w)
            yield from con.execute(f'SELECT rel, text FROM chunks WHERE {cond}', [f'%{w}%' for w in short_w])

    rank = 0
    for rel, text in keyword_rows():
        if rel in allowed and 'kw' not in best.setdefault(rel, {}):
            best[rel]['kw'] = (rank, text); rank += 1
            if rank >= 80:
                break

    scored = []
    for rel, b in best.items():
        if rel not in meta or not b:
            continue
        title, descr = meta[rel]
        s = sum(1 / (RRF_K + b[k][0]) for k in ('vec', 'kw') if k in b)
        hay = f'{title} {descr}'.lower()
        s += 0.006 * min(3, sum(1 for w in words if w.lower() in hay))  # query words in title/description
        if any(rel.startswith(px) for px in cfg['downrank']):  # day logs, raw material: findable but below summaries
            s *= cfg['downrankFactor']
        if 'vec' in b:
            text = con.execute('SELECT text FROM chunks WHERE id=?', (b['vec'][1],)).fetchone()[0]
        else:
            text = b['kw'][1]
        scored.append((s, rel, title, descr, text))
    out = []
    for s, rel, title, descr, text in sorted(scored, key=lambda x: -x[0])[:top]:
        snippet = re.sub(r'\s+', ' ', text.split('\n', 1)[-1])[:160]
        out.append({'path': rel, 'score': round(s * 1000, 1), 'title': title, 'description': descr, 'snippet': snippet})
    return out


def cmd_search(a, vault, cfg, db):
    if not db.exists():
        sys.exit('no index yet: run "python tools/vault_search.py index" first')
    res = search(a.query, cfg, db, a.top, a.scope)
    if a.json:
        print(json.dumps(res, ensure_ascii=False, indent=1)); return
    if not res:
        print('no results'); return
    for i, r in enumerate(res, 1):
        print(f"{i}. {r['path']}  ({r['score']})")
        if r['description']:
            print(f"   description: {r['description'][:150]}")
        print(f"   {r['snippet']}")


def cmd_status(_a, vault, cfg, db):
    if not db.exists():
        print(f'no index yet (vault: {vault})'); return
    con = connect(db)
    n = con.execute('SELECT COUNT(*) FROM files').fetchone()[0]; c = con.execute('SELECT COUNT(*) FROM chunks').fetchone()[0]
    print(f"vault: {vault}\nmode: {get_meta(con, 'model', '') or 'keyword'}\nnotes {n}, chunks {c}, last indexed {get_meta(con, 'indexed_at', '-')}, db {db.stat().st_size / 1e6:.2f} MB")


COMMANDS = ('index', 'search', 'status')


def with_default_command(argv):
    # Allow `vault_search.py [--config F] [--vault D] "query" ...` without the word "search".
    i = 0
    while i < len(argv):
        if argv[i] in ('--config', '--vault'):
            i += 2
        elif argv[i].startswith(('--config=', '--vault=')):
            i += 1
        else:
            break
    if i < len(argv) and argv[i] not in COMMANDS and argv[i] not in ('-h', '--help'):
        return argv[:i] + ['search'] + argv[i:]
    return argv


def main():
    for s in (sys.stdout, sys.stderr):
        try:
            s.reconfigure(encoding='utf-8')
        except AttributeError:
            pass
    ap = argparse.ArgumentParser(description='Local hybrid search over a shared agent memory vault')
    ap.add_argument('--config'); ap.add_argument('--vault')
    sp = ap.add_subparsers(dest='cmd', required=True)
    i = sp.add_parser('index'); i.add_argument('--semantic', action='store_true', help='also store embeddings (needs fastembed + numpy)')
    i.add_argument('--keyword', action='store_true', help='drop embeddings, keyword search only'); i.set_defaults(f=cmd_index)
    s = sp.add_parser('search'); s.add_argument('query'); s.add_argument('--top', type=int, default=5); s.add_argument('--json', action='store_true')
    s.add_argument('--scope', default='general', help='general (default), all, or a scope name from the config'); s.set_defaults(f=cmd_search)
    sp.add_parser('status').set_defaults(f=cmd_status)
    a = ap.parse_args(with_default_command(sys.argv[1:]))
    vault, cfg, db = load_config(a.config, a.vault)
    if not vault.is_dir():
        die(f'vault not found or not a folder: {vault}')
    if a.cmd == 'search' and a.scope not in ('general', 'all', *cfg['scopes']):
        die(f"unknown scope '{a.scope}'. Known: general, all, {', '.join(cfg['scopes']) or '(none)'}")
    a.f(a, vault, cfg, db)


if __name__ == '__main__':
    main()
