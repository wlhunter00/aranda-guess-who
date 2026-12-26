// Detects whether data received by one browser identifies the other player's secret card.
//
// The secret card is also one of the tiles on the board, so its id legitimately appears in
// board listings. A value counts as a leak only when it names the secret card outside a
// listing of (at least half of) the board.

export type Captured = {
  /** Which browser received it. */
  who: string;
  kind: 'ws' | 'http' | 'dom' | 'storage';
  /** Where it came from: socket URL, response URL, or a snapshot label. */
  source: string;
  text: string;
  /** Free-form marker set by the test, e.g. "round1:playing". */
  phase: string;
};

export type CardRef = {
  id: string;
  /** Other strings that identify the card on their own (image path, etc). */
  aliases?: string[];
};

export type Leak = { record: Captured; token: string; where: string };

const tokensOf = (c: CardRef) => [c.id, ...(c.aliases ?? [])].filter(Boolean);

function distinctBoardCards(text: string, board: CardRef[]): number {
  let n = 0;
  for (const c of board) if (tokensOf(c).some((t) => text.includes(t))) n++;
  return n;
}

function isListing(text: string, board: CardRef[]): boolean {
  return distinctBoardCards(text, board) >= Math.ceil(board.length / 2);
}

function walk(
  node: unknown,
  path: string,
  insideListing: boolean,
  secretTokens: string[],
  board: CardRef[],
  out: { token: string; where: string }[],
) {
  if (typeof node === 'string') {
    // A string may itself be embedded JSON (double-encoded payloads).
    const t = node.trim();
    if ((t.startsWith('{') || t.startsWith('[')) && t.length > 2) {
      try {
        walk(JSON.parse(t), path + '<json>', insideListing, secretTokens, board, out);
        return;
      } catch {
        /* plain string */
      }
    }
    if (insideListing) return;
    for (const tok of secretTokens) if (node.includes(tok)) out.push({ token: tok, where: path });
    return;
  }
  if (Array.isArray(node)) {
    const listing = insideListing || isListing(JSON.stringify(node), board);
    node.forEach((v, i) => walk(v, `${path}[${i}]`, listing, secretTokens, board, out));
    return;
  }
  if (node && typeof node === 'object') {
    const entries = Object.entries(node as Record<string, unknown>);
    // An object keyed by card id (e.g. {"grey:rachel": {...}, ...}) is a listing too.
    const keyed = isListing(JSON.stringify(entries.map(([k]) => k)), board);
    const listing = insideListing || keyed;
    for (const [k, v] of entries) {
      if (!listing) for (const tok of secretTokens) if (k.includes(tok)) out.push({ token: tok, where: `${path}.{key}` });
      walk(v, `${path}.${k}`, listing, secretTokens, board, out);
    }
  }
}

export type LeakOptions = {
  secret: CardRef;
  board: CardRef[];
  /** Records the test knows are public (e.g. a guess naming the card). */
  allow?: (r: Captured, where: string) => boolean;
};

export function findLeaks(records: Captured[], opts: LeakOptions): Leak[] {
  const secretTokens = tokensOf(opts.secret);
  const leaks: Leak[] = [];
  for (const r of records) {
    if (!secretTokens.some((t) => r.text.includes(t))) continue;
    const hits: { token: string; where: string }[] = [];
    let parsed: unknown;
    let isJson = false;
    try {
      parsed = JSON.parse(r.text);
      isJson = true;
    } catch {
      /* not JSON */
    }
    if (isJson) {
      walk(parsed, '$', false, secretTokens, opts.board, hits);
    } else if (!isListing(r.text, opts.board)) {
      // Opaque text (HTML, JS, binary-ish): only a full-board listing is acceptable.
      for (const tok of secretTokens) if (r.text.includes(tok)) hits.push({ token: tok, where: '(text)' });
    }
    for (const h of hits) {
      if (opts.allow?.(r, h.where)) continue;
      leaks.push({ record: r, token: h.token, where: h.where });
    }
  }
  return leaks;
}

export function describeLeaks(leaks: Leak[]): string {
  return leaks
    .map((l) => `[${l.record.who}] ${l.record.kind} ${l.record.source} @${l.record.phase} ${l.where}: "${l.token}" in ${l.record.text.slice(0, 300)}`)
    .join('\n');
}
