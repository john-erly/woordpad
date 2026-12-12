import { createFileRoute } from "@tanstack/react-router";
import { Settings } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import {
  cellKey,
  generateLevel,
  isDictionaryWord,
  remainingAt,
  samePath,
  type Point,
} from "@/lib/game/generate";
import { MEANINGS } from "@/lib/game/meanings";
import { APP_VERSION } from "@/lib/version";

function MeaningDialog({
  word,
  senses,
  onClose,
}: {
  word: string;
  senses: readonly { af: string; en: string }[];
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const ignoreClose = useRef(false);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      ignoreClose.current = true;
      document.body.style.overflow = previous;
      if (dialog.open) dialog.close();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      className="meaning-dialog"
      aria-label={`Betekenis van ${word}`}
      onClose={() => {
        if (!ignoreClose.current) onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <button type="button" className="dialog-x" aria-label="Maak toe" onClick={onClose}>
        ×
      </button>
      <p className="meaning-word">{word.toLocaleUpperCase("af-ZA")}</p>
      <div className="meaning-scroll">
        <ol>
          {senses.map((sense) => (
            <li key={`${sense.af}-${sense.en}`}>
              <span className="meaning-af">{sense.af}</span>
              <span className="meaning-en">{sense.en}</span>
            </li>
          ))}
        </ol>
      </div>
    </dialog>
  );
}

function LetterShower({ word, onDone }: { word: string; onDone: () => void }) {
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  const letters = Array.from(word);

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const ms = reduce ? 900 : 1600 + letters.length * 90;
    const timer = window.setTimeout(() => onDoneRef.current(), ms);
    return () => window.clearTimeout(timer);
  }, [word, letters.length]);

  return (
    <div className="shower" aria-hidden="true">
      {letters.map((glyph, index) => (
        <span
          key={`${word}-${index}`}
          className="shower-letter"
          style={{
            left: `calc(${((index + 0.5) / letters.length) * 100}% - 18px)`,
            animationDelay: `${index * 90}ms`,
            ["--drift" as string]: `${(index - (letters.length - 1) / 2) * 14}px`,
          }}
        >
          {glyph.toLocaleUpperCase("af-ZA")}
        </span>
      ))}
    </div>
  );
}

export const Route = createFileRoute("/")({ component: Home });

const STORAGE_KEY = "woordpad-progress";

type Progress = {
  level: number;
  found: string[];
  reveal: Reveal | null;
  extras: string[];
  discoveries: string[];
  hints: number;
};

type Reveal = { word: string; count: number };
type Shower = { word: string; id: number };

function readWords(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((word): word is string => typeof word === "string");
}

function readDiscoveries(value: unknown): string[] {
  return [...new Set(readWords(value))];
}

function readHints(value: unknown): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) return 0;
  return value;
}

function readReveal(value: unknown): Reveal | null {
  if (!value || typeof value !== "object") return null;
  const word = (value as { word?: unknown }).word;
  const count = (value as { count?: unknown }).count;
  if (typeof word !== "string" || !Number.isInteger(count) || (count as number) < 1) return null;
  return { word, count: count as number };
}

function emptyProgress(): Progress {
  return { level: 1, found: [], reveal: null, extras: [], discoveries: [], hints: 0 };
}

function loadProgress(): Progress {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyProgress();
    const data = JSON.parse(raw) as {
      version?: number;
      level?: number;
      found?: unknown;
      reveal?: unknown;
      extras?: unknown;
      discoveries?: unknown;
      hints?: unknown;
    };
    if (data.version !== 1 || !Number.isInteger(data.level) || (data.level ?? 0) < 1) {
      return emptyProgress();
    }
    return {
      level: data.level as number,
      found: readWords(data.found),
      reveal: readReveal(data.reveal),
      extras: readWords(data.extras),
      discoveries: readDiscoveries(data.discoveries),
      hints: readHints(data.hints),
    };
  } catch {
    return emptyProgress();
  }
}

function Home() {
  const [level, setLevel] = useState(1);
  const [found, setFound] = useState<string[]>([]);
  const [reveal, setReveal] = useState<Reveal | null>(null);
  const [extras, setExtras] = useState<string[]>([]);
  const [discoveries, setDiscoveries] = useState<string[]>([]);
  const [hints, setHints] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [meaning, setMeaning] = useState<string | null>(null);
  const [settings, setSettings] = useState(false);
  const [telling, setTelling] = useState(false);
  const [shower, setShower] = useState<Shower | null>(null);
  const [syncState, setSyncState] = useState<"idle" | "checking" | "current" | "offline">("idle");
  const [aside, setAside] = useState(false);
  const [path, setPath] = useState<Point[]>([]);
  const [bad, setBad] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const pathRef = useRef<Point[]>([]);
  const discoveriesRef = useRef<string[]>([]);
  const showerSeq = useRef(0);
  const dragging = useRef(false);
  const missTimer = useRef<number | null>(null);
  const columnRef = useRef<HTMLDivElement>(null);
  const topRef = useRef<HTMLDivElement>(null);
  const hintRef = useRef<HTMLParagraphElement>(null);
  const actionRef = useRef<HTMLButtonElement>(null);
  const creditRef = useRef<HTMLParagraphElement>(null);
  const [frame, setFrame] = useState({ width: 280, height: 520, chrome: 180 });

  const puzzle = useMemo(() => generateLevel(level), [level]);
  const foundSet = useMemo(() => {
    const live = new Set(puzzle.words.map((entry) => entry.word));
    return new Set(found.filter((word) => live.has(word)));
  }, [found, puzzle]);
  const done = foundSet.size === puzzle.words.length;
  const showHint = level === 1 && foundSet.size === 0;
  const longest = Math.max(1, ...puzzle.words.map((entry) => Array.from(entry.word).length));
  const fit = fitStage({
    width: frame.width,
    height: frame.height,
    chrome: frame.chrome,
    wordRows: puzzle.words.length,
    longest,
    cols: puzzle.width,
    rows: puzzle.height,
    items: 5 + (showHint ? 1 : 0),
  });
  const { chip, cell, chipGap, boardGap, wordGap, stack } = fit;

  useLayoutEffect(() => {
    const node = columnRef.current;
    if (!node) return;
    const measure = () => {
      const style = getComputedStyle(node);
      const pad = Number.parseFloat(style.paddingBottom) || 0;
      const chrome =
        (topRef.current?.offsetHeight ?? 0) +
        (hintRef.current?.offsetHeight ?? 0) +
        (actionRef.current?.offsetHeight ?? 0) +
        (creditRef.current?.offsetHeight ?? 0);
      setFrame({
        width: node.clientWidth,
        height: Math.max(0, node.clientHeight - pad),
        chrome,
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    window.addEventListener("resize", measure);
    window.visualViewport?.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
      window.visualViewport?.removeEventListener("resize", measure);
    };
  }, [showHint, done]);

  useEffect(() => {
    discoveriesRef.current = discoveries;
  }, [discoveries]);

  useEffect(() => {
    const saved = loadProgress();
    discoveriesRef.current = saved.discoveries;
    setLevel(saved.level);
    setFound(saved.found);
    setReveal(saved.reveal);
    setExtras(saved.extras);
    setDiscoveries(saved.discoveries);
    setHints(saved.hints);
    setNotice(saved.extras.at(-1) ?? null);
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: 1,
        level,
        found,
        reveal,
        extras,
        discoveries,
        hints,
      } satisfies Progress & { version: number }),
    );
  }, [hydrated, level, found, reveal, extras, discoveries, hints]);

  function giveHint() {
    const open = puzzle.words.filter((entry) => !foundSet.has(entry.word));
    if (open.length === 0) return;
    const shownFor = (word: string) => (reveal?.word === word ? reveal.count : 0);
    if (reveal && open.some((entry) => entry.word === reveal.word)) {
      const length = Array.from(reveal.word).length;
      if (reveal.count < length) {
        setReveal({ word: reveal.word, count: reveal.count + 1 });
        setHints((count) => count + 1);
        return;
      }
    }
    const pool = open.filter((entry) => shownFor(entry.word) < Array.from(entry.word).length);
    const pick = pool[Math.floor(Math.random() * pool.length)];
    if (!pick) return;
    setReveal({ word: pick.word, count: 1 });
    setHints((count) => count + 1);
  }

  function remember(next: Point[]) {
    pathRef.current = next;
    setPath(next);
  }

  function cellAt(clientX: number, clientY: number): Point | null {
    const hit = document.elementFromPoint(clientX, clientY);
    const node = hit instanceof Element ? hit.closest("[data-cell]") : null;
    if (!node) return null;
    const x = Number(node.getAttribute("data-x"));
    const y = Number(node.getAttribute("data-y"));
    if (!Number.isInteger(x) || !Number.isInteger(y)) return null;
    if (remainingAt(puzzle, foundSet, x, y) <= 0) return null;
    return { x, y };
  }

  function extend(next: Point | null) {
    if (!next) return;
    const prev = pathRef.current;
    if (prev.length === 0) {
      remember([next]);
      return;
    }
    const last = prev[prev.length - 1];
    if (!last || (last.x === next.x && last.y === next.y)) return;
    if (prev.length >= 2) {
      const before = prev[prev.length - 2];
      if (before && before.x === next.x && before.y === next.y) {
        remember(prev.slice(0, -1));
        return;
      }
    }
    if (prev.some((step) => step.x === next.x && step.y === next.y)) return;
    if (Math.abs(last.x - next.x) + Math.abs(last.y - next.y) !== 1) return;
    remember([...prev, next]);
  }

  function finish() {
    if (!dragging.current) return;
    dragging.current = false;
    const current = pathRef.current;
    const match = puzzle.words.find(
      (entry) => !foundSet.has(entry.word) && samePath(entry.path, current),
    );
    if (match) {
      setFound((prev) => (prev.includes(match.word) ? prev : [...prev, match.word]));
      setBad(false);
      remember([]);
      return;
    }
    const spelled = current
      .map((step) => puzzle.letters[cellKey(step.x, step.y)] ?? "")
      .join("");
    const listed = puzzle.words.some((entry) => entry.word === spelled);
    if (spelled.length >= 3 && !listed && isDictionaryWord(spelled)) {
      setExtras((prev) => (prev.includes(spelled) ? prev : [...prev, spelled]));
      if (!discoveriesRef.current.includes(spelled)) {
        const next = [...discoveriesRef.current, spelled];
        discoveriesRef.current = next;
        setDiscoveries(next);
        showerSeq.current += 1;
        setShower({ word: spelled, id: showerSeq.current });
      }
      setNotice(spelled);
      setAside(true);
      setBad(false);
      if (missTimer.current !== null) window.clearTimeout(missTimer.current);
      missTimer.current = window.setTimeout(() => {
        setAside(false);
        remember([]);
        missTimer.current = null;
      }, 700);
      return;
    }
    if (current.length >= 3) {
      setBad(true);
      if (missTimer.current !== null) window.clearTimeout(missTimer.current);
      missTimer.current = window.setTimeout(() => {
        setBad(false);
        remember([]);
        missTimer.current = null;
      }, 180);
      return;
    }
    remember([]);
  }

  useEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("sync")) return;
    url.searchParams.delete("sync");
    const next = `${url.pathname}${url.search}${url.hash}`;
    window.history.replaceState(window.history.state, "", next);
  }, []);

  async function syncApp() {
    setSyncState("checking");
    if (!navigator.onLine) {
      setSyncState("offline");
      return;
    }
    try {
      if ("caches" in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((key) => caches.delete(key)));
      }
      if ("serviceWorker" in navigator) {
        const registration = await navigator.serviceWorker.getRegistration();
        await registration?.unregister();
      }
    } catch {
      setSyncState("offline");
      return;
    }
    const url = new URL(window.location.href);
    url.searchParams.set("sync", String(Date.now()));
    window.location.replace(url.href);
  }

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (done) return;
    const start = cellAt(event.clientX, event.clientY);
    if (!start) return;
    if (missTimer.current !== null) {
      window.clearTimeout(missTimer.current);
      missTimer.current = null;
    }
    setBad(false);
    setAside(false);
    dragging.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
    remember([start]);
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (!dragging.current) return;
    extend(cellAt(event.clientX, event.clientY));
  }

  return (
    <main className="screen">
      {shower ? (
        <LetterShower key={shower.id} word={shower.word} onDone={() => setShower(null)} />
      ) : null}
      <div
        className="column"
        ref={columnRef}
        style={{ "--stack": `${stack}px` } as CSSProperties}
      >
        <div className="topbar" ref={topRef}>
          <button type="button" className="score" aria-label="Telling" onClick={() => setTelling(true)}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M4 7h16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              <path d="M6.5 12h11" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              <path d="M9 17h6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>
          <p className="level">Vlak {level}</p>
          <button
            type="button"
            className="gear"
            aria-label="Settings"
            onClick={() => {
              setSyncState("idle");
              setSettings(true);
            }}
          >
            <Settings size={22} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>
        {showHint ? <p className="hint" ref={hintRef}>Sleep oor die letters.</p> : null}
        <div
          className="words"
          aria-label="Woorde"
          style={{ "--chip": `${chip}px`, "--chip-gap": `${chipGap}px`, "--word-gap": `${wordGap}px` } as CSSProperties}
        >
              {puzzle.words.map((entry) => {
                const solved = foundSet.has(entry.word);
                const glyphs = Array.from(entry.word);
                const shown = solved ? glyphs.length : reveal?.word === entry.word ? reveal.count : 0;
                return (
                  <div
                    className="word-row"
                    key={entry.word}
                    aria-label={solved ? entry.word : `${glyphs.length} letters`}
                  >
                    {glyphs.map((glyph, index) => {
                      if (solved || index < shown) {
                        return (
                          <span className={solved ? "solved" : "peek"} key={`${entry.word}-${index}`}>
                            {glyph.toLocaleUpperCase("af-ZA")}
                          </span>
                        );
                      }
                      return <span className="blank" key={`${entry.word}-${index}`} />;
                    })}
                    {solved && MEANINGS[entry.word] ? (
                      <button
                        type="button"
                        className="info"
                        aria-label={`Betekenis van ${entry.word}`}
                        onClick={() =>
                          setMeaning((current) => (current === entry.word ? null : entry.word))
                        }
                      >
                        i
                      </button>
                    ) : null}
                  </div>
                );
              })}
            </div>
            {done ? null : (
              <button
                type="button"
                className="wenk"
                ref={actionRef}
                onClick={giveHint}
                disabled={
                  !puzzle.words.some((entry) => {
                    if (foundSet.has(entry.word)) return false;
                    const shown = reveal?.word === entry.word ? reveal.count : 0;
                    return shown < Array.from(entry.word).length;
                  })
                }
              >
                Wenk
              </button>
            )}
            <div
              className={bad ? "board-wrap shake" : "board-wrap"}
              style={{ "--cell": `${cell}px` } as CSSProperties}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={finish}
              onPointerCancel={finish}
            >
              <svg
                className="links"
                width={boardSize(puzzle.width, cell, boardGap)}
                height={boardSize(puzzle.height, cell, boardGap)}
                aria-hidden="true"
              >
                {path.slice(1).map((point, index) => {
                  const prev = path[index];
                  if (!prev) return null;
                  return (
                    <line
                      key={`${point.x}-${point.y}-${index}`}
                      x1={center(prev.x, cell, boardGap)}
                      y1={center(prev.y, cell, boardGap)}
                      x2={center(point.x, cell, boardGap)}
                      y2={center(point.y, cell, boardGap)}
                      stroke="#f7f3ec"
                      strokeWidth="6"
                      strokeLinecap="round"
                    />
                  );
                })}
              </svg>
              <div
                className="board"
                style={{
                  gridTemplateColumns: `repeat(${puzzle.width}, ${cell}px)`,
                  gridTemplateRows: `repeat(${puzzle.height}, ${cell}px)`,
                  gap: boardGap,
                }}
              >
                {puzzle.cells.map((point) => {
                  const left = remainingAt(puzzle, foundSet, point.x, point.y);
                  const letter = puzzle.letters[cellKey(point.x, point.y)] ?? "";
                  const active = path.some((step) => step.x === point.x && step.y === point.y);
                  if (left <= 0) {
                    return <div key={cellKey(point.x, point.y)} className="hole" style={slot(point, cell)} />;
                  }
                  return (
                    <div
                      key={cellKey(point.x, point.y)}
                      className={active ? (bad ? "tile bad" : aside ? "tile aside" : "tile on") : "tile"}
                      data-cell
                      data-x={point.x}
                      data-y={point.y}
                      style={slot(point, cell)}
                      aria-label={`${letter.toLocaleUpperCase("af-ZA")}, ${left}`}
                    >
                      <span className="tile-letter">{letter.toLocaleUpperCase("af-ZA")}</span>
                      <span className="tile-count">{left}</span>
                    </div>
                  );
                })}
              </div>
            </div>
            {done ? (
              <button
                type="button"
                className="next"
                ref={actionRef}
                onClick={() => {
                  setLevel((current) => current + 1);
                  setFound([]);
                  setReveal(null);
                  setExtras([]);
                  setNotice(null);
                  setAside(false);
                  remember([]);
                }}
              >
                Volgende
              </button>
            ) : null}
        <p className="credit" ref={creditRef}>
          Woordlys: <a href="https://lector.dev/free/afrikaans-frequency-list/">Lector</a>, CC BY-SA 4.0.
          Spelling: Translate.org.za, LGPL. Betekenisse: Wiktionary, CC BY-SA.
        </p>
        <div className="extra" aria-live="polite">
          {notice ? <span className="extra-word">{notice.toLocaleUpperCase("af-ZA")}</span> : null}
          <span className="extra-count">{extras.length}</span>
        </div>
        {meaning && MEANINGS[meaning] ? (
          <MeaningDialog
            word={meaning}
            senses={MEANINGS[meaning]}
            onClose={() => setMeaning(null)}
          />
        ) : null}
        {settings ? (
          <div className="meaning-scrim settings-scrim" onClick={() => setSettings(false)}>
            <div
              className="meaning-card settings-card"
              role="dialog"
              aria-label="Settings"
              onClick={(event) => event.stopPropagation()}
            >
              <p className="meaning-word">Settings</p>
              <p className="app-version">Version {APP_VERSION}</p>
              <button type="button" className="sync" onClick={syncApp} disabled={syncState === "checking"}>
                Sync / update app
              </button>
              {syncState === "checking" ? <p className="sync-note">Checking…</p> : null}
              {syncState === "current" ? <p className="sync-note">Up to date</p> : null}
              {syncState === "offline" ? <p className="sync-note">No connection</p> : null}
            </div>
          </div>
        ) : null}
        {telling ? (
          <div
            className="meaning-scrim settings-scrim"
            onClick={() => setTelling(false)}
            onPointerDown={(event) => event.stopPropagation()}
          >
            <div
              className="meaning-card settings-card score-card"
              role="dialog"
              aria-label="Telling"
              onClick={(event) => event.stopPropagation()}
              onPointerDown={(event) => event.stopPropagation()}
            >
              <button type="button" className="dialog-x" aria-label="Maak toe" onClick={() => setTelling(false)}>
                ×
              </button>
              <div className="score-lines">
                <p className="score-line">
                  <span>Vlak</span>
                  <span>{level}</span>
                </p>
                <p className="score-line">
                  <span>Woorde</span>
                  <span>{discoveries.length}</span>
                </p>
                <p className="score-line">
                  <span>Wenke</span>
                  <span>{hints}</span>
                </p>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </main>
  );
}

function fitCount(available: number, count: number, gap: number, cap: number): number {
  if (count <= 1) return Math.max(1, Math.min(cap, available));
  const raw = Math.floor((available - (count - 1) * gap) / count);
  return Math.max(1, Math.min(cap, raw));
}

function fitStage(opts: {
  width: number;
  height: number;
  chrome: number;
  wordRows: number;
  longest: number;
  cols: number;
  rows: number;
  items: number;
}): { chip: number; cell: number; chipGap: number; boardGap: number; wordGap: number; stack: number } {
  const narrow = opts.width < 360;
  const chipGap = narrow ? 4 : 8;
  const boardGap = narrow ? 4 : 8;
  const chipCap = fitCount(opts.width, opts.longest + 1, chipGap, 36);
  const cellCap = fitCount(opts.width, opts.cols, boardGap, 68);

  const pack = (t: number, roomy: boolean) => {
    const chip = Math.max(1, Math.floor(chipCap * t));
    const cell = Math.max(1, Math.floor(cellCap * t));
    const wordGap = roomy ? 10 : Math.max(2, Math.round(3 + 7 * t));
    const stack = roomy ? 28 : Math.max(6, Math.round(6 + 14 * t));
    const list = opts.wordRows * chip + Math.max(0, opts.wordRows - 1) * wordGap;
    const board = opts.rows * cell + Math.max(0, opts.rows - 1) * boardGap;
    const gaps = Math.max(0, opts.items - 1) * stack;
    return { chip, cell, chipGap, boardGap, wordGap, stack, total: opts.chrome + list + board + gaps };
  };

  const full = pack(1, true);
  if (full.total <= opts.height) return full;

  let lo = 0;
  let hi = 1;
  let best = pack(0, false);
  for (let step = 0; step < 18; step += 1) {
    const mid = (lo + hi) / 2;
    const trial = pack(mid, false);
    if (trial.total <= opts.height) {
      best = trial;
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return best;
}

function boardSize(count: number, cell: number, gap: number): number {
  return count * cell + Math.max(0, count - 1) * gap;
}

function center(index: number, cell: number, gap: number): number {
  return index * (cell + gap) + cell / 2;
}

function slot(point: Point, cell: number): { gridColumn: number; gridRow: number; width: number; height: number } {
  return {
    gridColumn: point.x + 1,
    gridRow: point.y + 1,
    width: cell,
    height: cell,
  };
}
