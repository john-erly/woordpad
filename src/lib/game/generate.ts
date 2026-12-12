import { WORDS } from "./words.ts";

const DICTIONARY = new Set(WORDS);

export function isDictionaryWord(word: string): boolean {
  return DICTIONARY.has(word);
}

export type Point = { x: number; y: number };

export type PlacedWord = {
  word: string;
  path: Point[];
};

export type Puzzle = {
  level: number;
  width: number;
  height: number;
  cells: Point[];
  letters: Record<string, string>;
  words: PlacedWord[];
};

const DIRS: Point[] = [
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0, y: 1 },
  { x: 0, y: -1 },
];

export function cellKey(x: number, y: number): string {
  return `${x},${y}`;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(items: readonly T[], rng: () => number): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const swap = out[i];
    out[i] = out[j] as T;
    out[j] = swap as T;
  }
  return out;
}

function lettersOf(word: string): string[] {
  return Array.from(word);
}

function specFor(level: number): { count: number; maxLen: number; span: number } {
  const count = Math.min(5, 3 + Math.floor((level - 1) / 2));
  const maxLen = Math.min(8, 4 + Math.floor((level - 1) / 5));
  const span = Math.min(9, maxLen + 1);
  return { count, maxLen, span };
}

function firstLevelForLength(length: number): number {
  if (length <= 4) return 1;
  return 1 + (length - 4) * 5;
}

const dueByWord = new Map<string, number>();

function scheduleDue(): void {
  if (dueByWord.size > 0) return;
  let pointer = 1;
  for (const word of WORDS) {
    const length = lettersOf(word).length;
    if (length < 3) continue;
    const due = Math.max(pointer, firstLevelForLength(length));
    dueByWord.set(word, due);
    pointer = due + 1;
  }
}

export function dueLevel(word: string): number | undefined {
  scheduleDue();
  return dueByWord.get(word);
}

const planCache = new Map<number, readonly string[]>();

function lowUseWord(level: number, eligible: readonly string[], avoid: ReadonlySet<string>): string | null {
  const tail = eligible.slice(Math.floor(eligible.length / 2));
  const unused = tail.filter((word) => !avoid.has(word));
  const pool = unused.length > 0 ? unused : tail;
  if (pool.length === 0) return null;
  const rng = mulberry32(level * 10007 + 29);
  return shuffle(pool, rng)[0] ?? null;
}

export function plannedWords(level: number): readonly string[] {
  const safe = Math.max(1, Math.floor(level));
  const cached = planCache.get(safe);
  if (cached) return cached;
  scheduleDue();
  const spec = specFor(safe);
  const eligible = WORDS.filter((word) => {
    const length = lettersOf(word).length;
    return length >= 3 && length <= spec.maxLen;
  });
  const used = new Set<string>();
  for (let previous = 1; previous < safe; previous += 1) {
    for (const word of plannedWords(previous)) used.add(word);
  }
  const missed = [...dueByWord.keys()].filter((word) => {
    const due = dueByWord.get(word);
    return due !== undefined && due < safe && !used.has(word);
  });
  if (missed.length > 0) {
    throw new Error(`Words not included by level ${safe - 1}: ${missed.slice(0, 8).join(", ")}`);
  }

  const overdue = eligible
    .filter((word) => {
      const due = dueByWord.get(word);
      return due !== undefined && due <= safe && !used.has(word);
    })
    .sort((a, b) => (dueByWord.get(a) ?? 0) - (dueByWord.get(b) ?? 0));
  const forced: string[] = [];
  const reserve = Math.min(spec.count - 2, overdue.length > 0 ? Math.max(1, Math.ceil(overdue.length / 8)) : 0);
  for (const word of overdue) {
    if (forced.length >= reserve) break;
    forced.push(word);
  }
  const rare = lowUseWord(safe, eligible, new Set([...used, ...forced]));
  if (rare && forced.length < spec.count - 1) forced.push(rare);
  planCache.set(safe, forced);
  return forced;
}

function bbox(grid: Map<string, string>, extra: Point[]): { w: number; h: number } {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const consider = (x: number, y: number) => {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  };
  for (const key of grid.keys()) {
    const [x, y] = key.split(",").map(Number);
    consider(x, y);
  }
  for (const cell of extra) consider(cell.x, cell.y);
  if (!Number.isFinite(minX)) return { w: 0, h: 0 };
  return { w: maxX - minX + 1, h: maxY - minY + 1 };
}

function fits(grid: Map<string, string>, extra: Point[], span: number): boolean {
  const box = bbox(grid, extra);
  return box.w <= span && box.h <= span;
}

function shareScore(word: string, grid: Map<string, string>): number {
  const have = new Map<string, number>();
  for (const letter of grid.values()) have.set(letter, (have.get(letter) ?? 0) + 1);
  const need = new Map<string, number>();
  for (const letter of lettersOf(word)) need.set(letter, (need.get(letter) ?? 0) + 1);
  let score = 0;
  for (const [letter, count] of need) score += Math.min(count, have.get(letter) ?? 0);
  return score;
}

function pathScore(path: readonly Point[], grid: Map<string, string>, usage: Map<string, number>): number {
  let reuse = 0;
  let spread = 0;
  for (const cell of path) {
    const id = cellKey(cell.x, cell.y);
    if (!grid.has(id)) continue;
    reuse += 1;
    if ((usage.get(id) ?? 0) <= 1) spread += 1;
  }
  return reuse * 10 + spread;
}

function placeWord(
  grid: Map<string, string>,
  word: string,
  rng: () => number,
  span: number,
  usage: Map<string, number>,
): Point[] | null {
  const letters = lettersOf(word);
  if (grid.size === 0) return letters.map((_, index) => ({ x: index, y: 0 }));

  const anchors: { x: number; y: number; index: number }[] = [];
  for (const [key, letter] of grid) {
    const [x, y] = key.split(",").map(Number);
    letters.forEach((ch, index) => {
      if (ch === letter) anchors.push({ x, y, index });
    });
  }
  if (anchors.length === 0) return null;

  let best: Point[] | null = null;
  let bestScore = -1;
  for (const anchor of shuffle(anchors, rng).slice(0, 16)) {
    const found = pathThrough(grid, letters, anchor, span, usage, rng);
    if (!found) continue;
    const score = pathScore(found, grid, usage);
    if (score > bestScore) {
      best = found;
      bestScore = score;
    }
  }
  if (!best || pathScore(best, grid, usage) < 10) return null;
  return best;
}

function pathThrough(
  grid: Map<string, string>,
  letters: string[],
  anchor: { x: number; y: number; index: number },
  span: number,
  usage: Map<string, number>,
  rng: () => number,
): Point[] | null {
  const path: (Point | undefined)[] = Array.from({ length: letters.length });
  path[anchor.index] = { x: anchor.x, y: anchor.y };
  let best: Point[] | null = null;
  let bestScore = -1;
  const budget = { n: 700 };

  const record = () => {
    const done = path.filter((cell): cell is Point => cell !== undefined);
    if (done.length !== letters.length) return;
    const score = pathScore(done, grid, usage);
    if (score > bestScore) {
      bestScore = score;
      best = done.map((cell) => ({ x: cell.x, y: cell.y }));
    }
  };

  const extend = (index: number, dir: 1 | -1) => {
    if (budget.n-- <= 0) return;
    const next = index + dir;
    if (next < 0 || next >= letters.length) {
      if (dir === 1) extend(anchor.index, -1);
      else record();
      return;
    }
    const prev = path[index];
    if (!prev) return;
    const need = letters[next];
    if (!need) return;
    const options: Point[] = [];
    for (const dirStep of DIRS) {
      const cell = { x: prev.x + dirStep.x, y: prev.y + dirStep.y };
      if (path.some((used) => used && used.x === cell.x && used.y === cell.y)) continue;
      const existing = grid.get(cellKey(cell.x, cell.y));
      if (existing !== undefined && existing !== need) continue;
      const filled = path.filter((used): used is Point => used !== undefined);
      if (!fits(grid, [...filled, cell], span)) continue;
      options.push(cell);
    }
    const ordered = shuffle(options, rng).sort((a, b) => {
      const aId = cellKey(a.x, a.y);
      const bId = cellKey(b.x, b.y);
      const aKnown = grid.has(aId) ? 0 : 1;
      const bKnown = grid.has(bId) ? 0 : 1;
      if (aKnown !== bKnown) return aKnown - bKnown;
      return (usage.get(aId) ?? 0) - (usage.get(bId) ?? 0);
    });
    for (const cell of ordered) {
      path[next] = cell;
      extend(next, dir);
      path[next] = undefined;
    }
  };

  extend(anchor.index, 1);
  return best;
}

function placeStraight(grid: Map<string, string>, word: string): Point[] {
  const letters = lettersOf(word);
  let y = 0;
  if (grid.size > 0) {
    let maxY = -Infinity;
    for (const key of grid.keys()) {
      maxY = Math.max(maxY, Number(key.split(",")[1]));
    }
    y = maxY + 1;
  }
  return letters.map((_, index) => ({ x: index, y }));
}

function commit(grid: Map<string, string>, word: string, path: Point[]) {
  const letters = lettersOf(word);
  path.forEach((cell, index) => {
    const id = cellKey(cell.x, cell.y);
    const letter = letters[index];
    const prev = grid.get(id);
    if (letter === undefined || (prev !== undefined && prev !== letter)) {
      throw new Error(`Letter conflict on ${word}`);
    }
    grid.set(id, letter);
  });
}

function poolFor(maxLen: number, level: number, rng: () => number): string[] {
  const eligible = WORDS.filter((word) => lettersOf(word).length <= maxLen);
  const reach = Math.min(eligible.length, 100 + level * 20);
  return shuffle(eligible.slice(0, reach), rng);
}

export function buildLevel(level: number): Puzzle {
  const safeLevel = Math.max(1, Math.floor(level));
  const rng = mulberry32(safeLevel * 10007 + 17);
  const spec = specFor(safeLevel);
  const forced = plannedWords(safeLevel);
  const grid = new Map<string, string>();
  const placed: PlacedWord[] = [];
  const used = new Set<string>(forced);

  const usage = new Map<string, number>();
  const note = (path: Point[]) => {
    for (const cell of path) {
      const id = cellKey(cell.x, cell.y);
      usage.set(id, (usage.get(id) ?? 0) + 1);
    }
  };

  for (const word of forced) {
    const path = placeWord(grid, word, rng, spec.span, usage) ?? placeStraight(grid, word);
    commit(grid, word, path);
    note(path);
    placed.push({ word, path });
  }

  let guard = 0;
  while (placed.length < spec.count && guard < 8) {
    guard += 1;
    const ranked = poolFor(spec.maxLen, safeLevel, rng)
      .filter((word) => !used.has(word))
      .map((word) => ({ word, share: shareScore(word, grid), roll: rng() }))
      .sort((a, b) => b.share - a.share || a.roll - b.roll)
      .slice(0, 20);
    let best: { word: string; path: Point[]; score: number } | null = null;
    for (const { word } of ranked) {
      const path = placeWord(grid, word, rng, spec.span, usage);
      if (!path) continue;
      const score = pathScore(path, grid, usage);
      if (!best || score > best.score) best = { word, path, score };
    }
    if (!best) {
      const spare = ranked[0];
      if (!spare) break;
      const path = placeStraight(grid, spare.word);
      commit(grid, spare.word, path);
      note(path);
      placed.push({ word: spare.word, path });
      used.add(spare.word);
      continue;
    }
    commit(grid, best.word, best.path);
    note(best.path);
    placed.push({ word: best.word, path: best.path });
    used.add(best.word);
  }

  if (placed.length < 3) {
    throw new Error("Could not place a level");
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const key of grid.keys()) {
    const [x, y] = key.split(",").map(Number);
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }

  const letters: Record<string, string> = {};
  const cells: Point[] = [];
  for (const [key, letter] of grid) {
    const [x, y] = key.split(",").map(Number);
    const point = { x: x - minX, y: y - minY };
    letters[cellKey(point.x, point.y)] = letter;
    cells.push(point);
  }
  cells.sort((a, b) => a.y - b.y || a.x - b.x);

  const words = placed
    .map((entry) => ({
      word: entry.word,
      path: entry.path.map((cell) => ({ x: cell.x - minX, y: cell.y - minY })),
    }))
    .sort((a, b) => {
      const lengthDelta = lettersOf(a.word).length - lettersOf(b.word).length;
      if (lengthDelta !== 0) return lengthDelta;
      return a.word.localeCompare(b.word, "af");
    });

  return {
    level: safeLevel,
    width: maxX - minX + 1,
    height: maxY - minY + 1,
    cells,
    letters,
    words,
  };
}

export function generateLevel(level: number): Puzzle {
  return buildLevel(level);
}

export function samePath(a: readonly Point[], b: readonly Point[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((cell, index) => cell.x === b[index]?.x && cell.y === b[index]?.y);
}

export function remainingAt(puzzle: Puzzle, found: ReadonlySet<string>, x: number, y: number): number {
  let count = 0;
  for (const entry of puzzle.words) {
    if (found.has(entry.word)) continue;
    if (entry.path.some((cell) => cell.x === x && cell.y === y)) count += 1;
  }
  return count;
}
