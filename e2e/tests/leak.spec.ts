import { expect, test } from '@playwright/test';
import { findLeaks, type Captured } from '../lib/leak';

// Proves the leak detector itself: it must catch a planted leak and pass clean traffic.
const board = Array.from({ length: 24 }, (_, i) => ({ id: `grey:card${i}`, aliases: [`cards/grey/card${i}.jpg`] }));
const secret = board[7];
const rec = (text: string): Captured => ({ who: 'host', kind: 'ws', source: 'ws://x', text, phase: 'round1:playing' });

test.describe('leak detector', () => {
  test('ignores the secret inside a full board listing', () => {
    const msg = JSON.stringify({ type: 'state', board: board.map((c) => ({ id: c.id, img: c.aliases[0] })), you: { secret: 'grey:card2' } });
    expect(findLeaks([rec(msg)], { secret, board })).toEqual([]);
  });
  test('catches a standalone field naming the secret', () => {
    const msg = JSON.stringify({ type: 'state', board: board.map((c) => c.id), opponent: { secret: secret.id } });
    const leaks = findLeaks([rec(msg)], { secret, board });
    expect(leaks).toHaveLength(1);
    expect(leaks[0].where).toBe('$.opponent.secret');
  });
  test('catches the secret by image path and in double-encoded JSON', () => {
    const msg = JSON.stringify({ payload: JSON.stringify({ players: [{ id: 'a' }, { id: 'b', card: { img: secret.aliases[0] } }] }) });
    expect(findLeaks([rec(msg)], { secret, board })).toHaveLength(1);
  });
  test('catches the secret in non-JSON text', () => {
    expect(findLeaks([rec(`secret=${secret.id}`)], { secret, board })).toHaveLength(1);
  });
  test('honours the allow list for public actions', () => {
    const msg = JSON.stringify({ type: 'guess', cardId: secret.id });
    expect(findLeaks([rec(msg)], { secret, board, allow: (_r, where) => where === '$.cardId' })).toEqual([]);
  });
});
