import { describe, expect, it } from 'vitest';
import { intervalName, noteName, parseNote } from '../src/core/music';

describe('music', () => {
  it('names notes with sharps and octave', () => {
    expect(noteName(60)).toBe('C4');
    expect(noteName(61)).toBe('C♯4');
    expect(noteName(40)).toBe('E2');
    expect(noteName(76)).toBe('E5');
    expect(noteName(59)).toBe('B3');
    expect(noteName(59, 'de')).toBe('H3');
  });
  it('parses names', () => {
    expect(parseNote('C3')).toBe(48);
    expect(parseNote('C#3')).toBe(49);
    expect(parseNote('B4')).toBe(71);
    expect(parseNote('H4')).toBe(71);
  });
  it('names intervals with direction', () => {
    expect(intervalName(4)).toBe('major third, up');
    expect(intervalName(-7)).toBe('perfect fifth, down');
    expect(intervalName(6)).toBe('tritone, up');
    expect(intervalName(12)).toBe('octave, up');
  });
});
