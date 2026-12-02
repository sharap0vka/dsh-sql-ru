// A small but careful JS tokenizer for rewriting string literals.
// Handles comments, quoted strings, template literals with nested `${}` code,
// and regex literals via the usual "can a regex start here?" heuristic.
// CJK only ever occurs inside strings and comments, so the caller validates the
// result by asserting that no CJK remains in code regions.

const ID_START = /[A-Za-z_$\u0080-\uffff]/;
const ID_PART = /[A-Za-z0-9_$\u0080-\uffff]/;
const WS = /\s/;

export function scan(src) {
  const n = src.length;
  const literals = [];
  const comments = [];
  let i = 0;

  const regexAllowed = (prev) => {
    if (prev === null) return true;
    if (prev.type === 'ident') {
      return /^(return|typeof|instanceof|in|of|new|delete|void|throw|case|do|else|yield|await)$/.test(prev.value);
    }
    if (prev.type === 'str' || prev.type === 'regex' || prev.type === 'num' || prev.type === 'comment') return false;
    return prev.value !== ')' && prev.value !== ']' && prev.value !== '}';
  };

  function skipLineComment() {
    const start = i;
    while (i < n && src[i] !== '\n') i++;
    comments.push({ start, end: i });
  }

  function skipBlockComment() {
    const start = i;
    i += 2;
    while (i + 1 < n && !(src[i] === '*' && src[i + 1] === '/')) i++;
    i = Math.min(n, i + 2);
    comments.push({ start, end: i });
  }

  function skipRegex() {
    i++;
    let inClass = false;
    while (i < n) {
      const c = src[i];
      if (c === '\\') { i += 2; continue; }
      if (inClass) { if (c === ']') inClass = false; i++; continue; }
      if (c === '[') { inClass = true; i++; continue; }
      if (c === '/') { i++; break; }
      if (c === '\n') break;
      i++;
    }
    while (i < n && ID_PART.test(src[i])) i++;
  }

  function readString(q) {
    const start = i;
    i++;
    while (i < n) {
      const c = src[i];
      if (c === '\\') { i += 2; continue; }
      if (c === q) { i++; break; }
      if (c === '\n') break;
      i++;
    }
    literals.push({ start, end: i, kind: q === '"' ? 'double' : 'single', raw: src.slice(start, i) });
  }

  function readTemplate() {
    const start = i;
    i++;
    while (i < n) {
      const c = src[i];
      if (c === '\\') { i += 2; continue; }
      if (c === '`') { i++; break; }
      if (c === '$' && src[i + 1] === '{') { i += 2; scanCode(true); continue; }
      i++;
    }
    literals.push({ start, end: i, kind: 'template', raw: src.slice(start, i) });
  }

  function scanCode(stopAtBrace) {
    let depth = 0;
    let prev = null;
    while (i < n) {
      const c = src[i];
      if (WS.test(c)) { i++; continue; }
      if (c === '/' && src[i + 1] === '/') { skipLineComment(); prev = { type: 'comment', value: '' }; continue; }
      if (c === '/' && src[i + 1] === '*') { skipBlockComment(); prev = { type: 'comment', value: '' }; continue; }
      if (c === "'" || c === '"') { readString(c); prev = { type: 'str', value: '' }; continue; }
      if (c === '`') { readTemplate(); prev = { type: 'str', value: '' }; continue; }
      if (c === '/' && regexAllowed(prev)) { skipRegex(); prev = { type: 'regex', value: '' }; continue; }
      if (ID_START.test(c)) {
        let j = i;
        while (j < n && ID_PART.test(src[j])) j++;
        prev = { type: 'ident', value: src.slice(i, j) };
        i = j;
        continue;
      }
      if (/[0-9]/.test(c)) {
        let j = i;
        while (j < n && /[0-9a-zA-Z_.]/.test(src[j])) j++;
        prev = { type: 'num', value: src.slice(i, j) };
        i = j;
        continue;
      }
      if (c === '{') { depth++; prev = { type: 'punct', value: '{' }; i++; continue; }
      if (c === '}') {
        if (stopAtBrace && depth === 0) { i++; return; }
        depth--;
        prev = { type: 'punct', value: '}' };
        i++;
        continue;
      }
      prev = { type: 'punct', value: c };
      i++;
    }
  }

  scanCode(false);
  literals.sort((a, b) => a.start - b.start);
  return { literals, comments };
}

export function decode(raw) {
  const body = raw.slice(1, -1);
  let out = '';
  for (let k = 0; k < body.length; k++) {
    const c = body[k];
    if (c !== '\\') { out += c; continue; }
    const e = body[k + 1];
    k++;
    switch (e) {
      case 'n': out += '\n'; break;
      case 'r': out += '\r'; break;
      case 't': out += '\t'; break;
      case 'b': out += '\b'; break;
      case 'f': out += '\f'; break;
      case 'v': out += '\v'; break;
      case '0': out += '\0'; break;
      case 'x': out += String.fromCharCode(parseInt(body.slice(k + 1, k + 3), 16)); k += 2; break;
      case 'u':
        if (body[k + 1] === '{') {
          const close = body.indexOf('}', k);
          out += String.fromCodePoint(parseInt(body.slice(k + 2, close), 16));
          k = close;
        } else {
          out += String.fromCharCode(parseInt(body.slice(k + 1, k + 5), 16));
          k += 4;
        }
        break;
      case '\n': break;
      case '\r': if (body[k + 1] === '\n') k++; break;
      default: out += e;
    }
  }
  return out;
}

// Returns the index just past the `}` closing an interpolation that starts at `from`.
function interpolationEnd(value, from) {
  let depth = 1;
  let k = from;
  while (k < value.length) {
    const c = value[k];
    if (c === '\\') { k += 2; continue; }
    if (c === "'" || c === '"' || c === '`') {
      const q = c;
      k++;
      while (k < value.length) {
        if (value[k] === '\\') { k += 2; continue; }
        if (value[k] === q) { k++; break; }
        k++;
      }
      continue;
    }
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (depth === 0) return k + 1; }
    k++;
  }
  return -1;
}

// Encodes a runtime string back into a literal. For templates, `${...}` spans are
// emitted verbatim as live code; only plain text is escaped.
export function encodeLiteral(value, kind) {
  if (kind === 'template') {
    let body = '';
    let i = 0;
    while (i < value.length) {
      if (value[i] === '$' && value[i + 1] === '{') {
        const end = interpolationEnd(value, i + 2);
        if (end < 0) throw new Error('unbalanced interpolation: ' + value.slice(0, 60));
        body += value.slice(i, end);
        i = end;
        continue;
      }
      const c = value[i];
      if (c === '\\') body += '\\\\';
      else if (c === '`') body += '\\`';
      else body += c;
      i++;
    }
    return '`' + body + '`';
  }
  const q = kind === 'double' ? '"' : "'";
  return q + value.replace(/\\/g, '\\\\').replace(new RegExp(q, 'g'), '\\' + q).replace(/\n/g, '\\n').replace(/\r/g, '\\r') + q;
}

const CJK = /[\u3000-\u303f\u4e00-\u9fff\uff00-\uffef]/;

// Rewrites every literal whose decoded value is a key of `map` (value -> Russian).
export function rewrite(src, map, allow) {
  const { literals, comments } = scan(src);
  const ranges = [...literals, ...comments].sort((a, b) => a.start - b.start);
  const codeCjk = [];
  let pos = 0;
  for (const r of ranges) {
    for (let k = pos; k < r.start; k++) if (CJK.test(src[k])) codeCjk.push(k);
    pos = Math.max(pos, r.end);
  }
  for (let k = pos; k < src.length; k++) if (CJK.test(src[k])) codeCjk.push(k);

  const byValue = new Map(Object.entries(map));
  const used = new Set();
  let out = '';
  let cursor = 0;
  let replaced = 0;
  for (const lit of literals) {
    if (lit.start < cursor) continue;
    if (allow !== undefined && !allow(lit)) continue;
    const value = decode(lit.raw);
    if (!byValue.has(value)) continue;
    out += src.slice(cursor, lit.start) + encodeLiteral(byValue.get(value), lit.kind);
    cursor = lit.end;
    replaced++;
    used.add(value);
  }
  out += src.slice(cursor);

  const unused = [...byValue.keys()].filter((k) => !used.has(k));
  const remaining = [...new Set((out.match(new RegExp(CJK, 'g')) || []))];
  return { out, replaced, codeCjk, unused, literalCount: literals.length, commentCount: comments.length };
}
