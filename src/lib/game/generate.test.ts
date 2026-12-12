import assert from "node:assert/strict";
import test from "node:test";
import { buildLevel, cellKey, dueLevel, plannedWords } from "./generate.ts";
import { WORDS } from "./words.ts";

function spell(puzzle: ReturnType<typeof buildLevel>, path: { x: number; y: number }[]): string {
  return path.map((cell) => puzzle.letters[cellKey(cell.x, cell.y)]).join("");
}

test("levels are solvable paths on a shared grid", () => {
  let shared = 0;
  for (let level = 1; level <= 12; level++) {
    const puzzle = buildLevel(level);
    const again = buildLevel(level);
    assert.deepEqual(again.words.map((entry) => entry.word), puzzle.words.map((entry) => entry.word));
    assert.ok(puzzle.words.length >= 3);
    const lengths = puzzle.words.map((entry) => Array.from(entry.word).length);
    const sorted = lengths.slice().sort((a, b) => a - b);
    assert.deepEqual(lengths, sorted);

    for (let i = 1; i < puzzle.words.length; i++) {
      const prev = puzzle.words[i - 1];
      const curr = puzzle.words[i];
      if (!prev || !curr) continue;
      if (Array.from(prev.word).length === Array.from(curr.word).length) {
        assert.ok(prev.word.localeCompare(curr.word, "af") <= 0);
      }
    }

    const used = new Map<string, number>();
    for (const entry of puzzle.words) {
      assert.equal(spell(puzzle, entry.path), entry.word);
      assert.equal(entry.path.length, Array.from(entry.word).length);
      const seen = new Set<string>();
      entry.path.forEach((cell, index) => {
        const id = cellKey(cell.x, cell.y);
        assert.equal(seen.has(id), false);
        seen.add(id);
        if (index > 0) {
          const prev = entry.path[index - 1];
          assert.ok(prev);
          assert.equal(Math.abs(prev.x - cell.x) + Math.abs(prev.y - cell.y), 1);
        }
        used.set(id, (used.get(id) ?? 0) + 1);
      });
    }

    let multi = 0;
    for (const cell of puzzle.cells) {
      const id = cellKey(cell.x, cell.y);
      assert.ok(used.has(id));
      assert.equal(puzzle.letters[id], spell(puzzle, [cell]));
      const times = used.get(id) ?? 0;
      if (times > 1) {
        shared += 1;
        multi += times - 1;
      }
    }
    assert.ok(multi >= puzzle.words.length - 1, `level ${level} reused ${multi}`);
  }
  assert.ok(shared > 0, "expected some shared letters");
});

test("every word is included by the level it is due", () => {
  let last = 1;
  for (const word of WORDS) {
    const due = dueLevel(word);
    assert.equal(typeof due, "number", word);
    last = Math.max(last, due ?? 0);
  }
  const seen = new Set<string>();
  for (let level = 1; level <= last; level += 1) {
    for (const word of plannedWords(level)) seen.add(word);
  }
  const missing = WORDS.filter((word) => !seen.has(word));
  assert.deepEqual(missing, []);
});

test("a level places its due word and a rarer word", () => {
  for (const level of [1, 6, 11, 16, 21]) {
    const puzzle = buildLevel(level);
    const planned = plannedWords(level);
    assert.ok(planned.length >= 1);
    for (const word of planned) {
      assert.ok(puzzle.words.some((entry) => entry.word === word), `${word} missing on level ${level}`);
    }
    const lengths = puzzle.words.map((entry) => Array.from(entry.word).length);
    const cap = level < 6 ? 4 : level < 11 ? 5 : level < 16 ? 6 : level < 21 ? 7 : 8;
    assert.ok(Math.max(...lengths) <= cap);
  }
});
