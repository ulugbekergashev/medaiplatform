/**
 * Robust JSON extraction + repair for LLM output.
 * Free/open models often wrap JSON in prose or fenced blocks, or emit minor
 * syntax slips (trailing commas, smart quotes). We try increasingly forgiving
 * strategies before giving up.
 */

export function extractJson<T = any>(raw: string): T {
  const text = (raw ?? '').trim();
  if (!text) throw new JsonParseError('empty model output', raw);
  const done = (o: unknown) => normalizeSchemaEcho(o) as T;

  // 1. Straight parse
  try { return done(JSON.parse(text)); } catch { /* continue */ }

  // 2. Fenced ```json ... ``` block
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) {
    const candidate = fenced[1].trim();
    try { return done(JSON.parse(candidate)); } catch { /* continue */ }
    try { return done(JSON.parse(repair(candidate))); } catch { /* continue */ }
  }

  // 3. First balanced { } or [ ] slice
  const sliced = sliceBalanced(text);
  if (sliced) {
    try { return done(JSON.parse(sliced)); } catch { /* continue */ }
    try { return done(JSON.parse(repair(sliced))); } catch { /* continue */ }
  }

  // 4. Repair the whole thing
  try { return done(JSON.parse(repair(text))); } catch { /* continue */ }

  throw new JsonParseError('could not parse JSON from model output', raw);
}

/**
 * Some fast models (notably Gemini Flash) occasionally echo the JSON *schema*
 * back instead of the data — wrapping every value as `{ type, value }` and
 * arrays as `{ type:'array', items:[...] }`, with a top-level
 * `{ type:'object', properties:{...} }`. That parses as valid JSON but the
 * wrong shape, so the repair pass never fires. This unwraps such echoes back
 * into plain data. No-op for correctly-shaped output.
 */
function isSchemaEcho(o: any): boolean {
  return o && typeof o === 'object' && !Array.isArray(o)
    && o.type === 'object' && o.properties && typeof o.properties === 'object';
}

function unwrapProp(p: any): any {
  if (p && typeof p === 'object' && !Array.isArray(p)) {
    if ('value' in p) return normalizeSchemaEcho(p.value);
    if (p.type === 'object' && p.properties) return normalizeSchemaEcho(p);
    if (p.type === 'array') {
      const items = p.value ?? p.items ?? p.default ?? [];
      return Array.isArray(items) ? items.map(normalizeSchemaEcho) : [];
    }
    if ('default' in p) return normalizeSchemaEcho(p.default);
  }
  return normalizeSchemaEcho(p);
}

export function normalizeSchemaEcho(node: any): any {
  if (Array.isArray(node)) return node.map(normalizeSchemaEcho);
  if (node && typeof node === 'object') {
    if (isSchemaEcho(node)) {
      const out: Record<string, any> = {};
      for (const [k, v] of Object.entries(node.properties)) out[k] = unwrapProp(v);
      return out;
    }
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(node)) out[k] = normalizeSchemaEcho(v);
    return out;
  }
  return node;
}

/** Find the first complete top-level {...} or [...] respecting strings/escapes. */
function sliceBalanced(s: string): string | null {
  const startObj = s.indexOf('{');
  const startArr = s.indexOf('[');
  let start = -1;
  if (startObj === -1) start = startArr;
  else if (startArr === -1) start = startObj;
  else start = Math.min(startObj, startArr);
  if (start === -1) return null;

  const open = s[start];
  const close = open === '{' ? '}' : ']';
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < s.length; i++) {
    const ch = s[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === open) depth++;
    else if (ch === close) {
      depth--;
      if (depth === 0) return s.slice(start, i + 1);
    }
  }
  return null;
}

// Non-printable control chars (keep \t \n \r). Built via RegExp to avoid
// embedding literal control bytes in source.
const SMART_DQUOTES = new RegExp('[\\u201C\\u201D]', 'g');
const SMART_SQUOTES = new RegExp('[\\u2018\\u2019]', 'g');
const CONTROL_CHARS = new RegExp('[\\x00-\\x08\\x0B\\x0C\\x0E-\\x1F]', 'g');

function repair(s: string): string {
  return s
    .replace(SMART_DQUOTES, '"')
    .replace(SMART_SQUOTES, "'")
    .replace(/,\s*([}\]])/g, '$1')   // trailing commas before } or ]
    .replace(CONTROL_CHARS, ' ');
}

export class JsonParseError extends Error {
  raw: string;
  constructor(msg: string, raw: string) {
    super(msg);
    this.name = 'JsonParseError';
    this.raw = raw;
  }
}
