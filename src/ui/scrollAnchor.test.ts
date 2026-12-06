import { beforeEach, describe, expect, it } from 'vitest';
import { anchorFor, blockForLine, clearScrollAnchor, recordTopLine, topBlockLine } from './scrollAnchor';

describe('scroll anchor handoff (reading ⇄ editing)', () => {
  beforeEach(() => clearScrollAnchor());

  it('hands the line to the OTHER mode of the same note', () => {
    recordTopLine('A.md', 'reading', 40);
    expect(anchorFor('A.md', 'editing')).toBe(40);
  });

  it('ignores the same mode (a remount is not a toggle)', () => {
    recordTopLine('A.md', 'reading', 40);
    expect(anchorFor('A.md', 'reading')).toBeNull();
  });

  it('ignores a different note, and only the latest recording counts', () => {
    recordTopLine('A.md', 'reading', 40);
    recordTopLine('B.md', 'reading', 1); // opened B since
    expect(anchorFor('A.md', 'editing')).toBeNull();
  });

  it('does nothing when the previous screen was at the top', () => {
    recordTopLine('A.md', 'editing', 1);
    expect(anchorFor('A.md', 'reading')).toBeNull();
  });
});

describe('reading-view block maths', () => {
  const blocks = [
    { line: 1, top: -400 },
    { line: 5, top: -120 },
    { line: 9, top: 2 }, // within slack of the edge
    { line: 14, top: 180 },
  ];

  it('topBlockLine: the last block starting at/above the top edge', () => {
    expect(topBlockLine(blocks)).toBe(9);
    expect(topBlockLine(blocks, 0)).toBe(5);
    expect(topBlockLine([{ line: 3, top: 50 }])).toBeNull();
  });

  it('blockForLine: the latest block starting at/before the target', () => {
    expect(blockForLine(blocks, 9)?.line).toBe(9);
    expect(blockForLine(blocks, 12)?.line).toBe(9); // inside a long block
    expect(blockForLine(blocks, 0)).toBeNull();
  });
});
