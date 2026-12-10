import { describe, expect, it } from 'vitest';
import { deadRoomDiagnosis } from './net.ts';

/**
 * The restart-aware dead-room note: the diagnosis is one
 * pure decision — everything around it is socket plumbing. The restart test
 * is per seat: rooms die with the process that created them.
 */
describe('dead-room diagnosis', () => {
  it('a denied code whose seat came from a different server boot is a lost room', () => {
    expect(deadRoomDiagnosis(true, true)).toBe('room-gone-restart');
  });

  it('a wrong code stays just a wrong code — never blamed on a restart', () => {
    expect(deadRoomDiagnosis(false, true)).toBe('unknown-room'); // typo after a restart
    expect(deadRoomDiagnosis(false, false)).toBe('unknown-room'); // classic typo
  });

  it('a remembered seat denied by the SAME boot is not restart talk', () => {
    // e.g. a stale invite link for a room the host deliberately left.
    expect(deadRoomDiagnosis(true, false)).toBe('unknown-room');
  });
});
