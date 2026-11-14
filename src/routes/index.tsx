import { createFileRoute } from "@tanstack/react-router";
import { Settings } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import {
  cellKey,
  generateLevel,
  isDictionaryWord,
  remainingAt,
  samePath,
  type Point,
} from "@/lib/game/generate";
import { MEANINGS } from "@/lib/game/meanings";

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

export const Route = createFileRoute("/")({ component: Home });

const STORAGE_KEY = "woordpad-progress";

type Progress = { level: number; found: string[]; reveal: Reveal | null; extras: string[] };

type Reveal = { word: string; count: number };

function readExtras(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((word): word is string => typeof word === "string");
}

function readReveal(value: unknown): Reveal | null {
  if (!value || typeof value !== "object") return null;
  const word = (value as { word?: unknown }).word;
  const count = (value as { count?: unknown }).count;
  if (typeof word !== "string" || !Number.isInteger(count) || (count as number) < 1) return null;
  return { word, count: count as number };
}

function loadProgress(): Progress {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { level: 1, found: [], reveal: null, extras: [] };
    const data = JSON.parse(raw) as {
      version?: number;
      level?: number;
      found?: unknown;
      reveal?: unknown;
      extras?: unknown;
    };
    if (data.version !== 1 || !Number.isInteger(data.level) || (data.level ?? 0) < 1) {
      return { level: 1, found: [], reveal: null, extras: [] };
    }
    const found = Array.isArray(data.found)
      ? data.found.filter((word): word is string => typeof word === "string")
      : [];
    return { level: data.level as number, found, reveal: readReveal(data.reveal), extras: readExtras(data.extras) };
  } catch {
    return { level: 1, found: [], reveal: null, extras: [] };
  }
}

function Home() {
  const [level, setLevel] = useState(1);
  const [found, setFound] = useState<string[]>([]);
  const [reveal, setReveal] = useState<Reveal | null>(null);
  const [extras, setExtras] = useState<string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [meaning, setMeaning] = useState<string | null>(null);
  const [settings, setSettings] = useState(false);
  const [syncState, setSyncState] = useState<"idle" | "checking" | "current" | "offline">("idle");
  const [aside, setAside] = useState(false);
  const [path, setPath] = useState<Point[]>([]);
  const [bad, setBad] = useState(false);
  const [cell, setCell] = useState(64);
  const [hydrated, setHydrated] = useState(false);
  const pathRef = useRef<Point[]>([]);
  const dragging = useRef(false);
  const missTimer = useRef<number | null>(null);
  const reloadOnUpdate = useRef(false);

  const puzzle = useMemo(() => generateLevel(level), [level]);
  const foundSet = useMemo(() => {
    const live = new Set(puzzle.words.map((entry) => entry.word));
    return new Set(found.filter((word) => live.has(word)));
  }, [found, puzzle]);
  const done = foundSet.size === puzzle.words.length;

  useEffect(() => {
    const saved = loadProgress();
    setLevel(saved.level);
    setFound(saved.found);
    setReveal(saved.reveal);
    setExtras(saved.extras);
    setNotice(saved.extras.at(-1) ?? null);
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ version: 1, level, found, reveal, extras } satisfies Progress & { version: number }),
    );
  }, [hydrated, level, found, reveal, extras]);

  useEffect(() => {
    const measure = () => setCell(tileSize(puzzle.width));
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [puzzle.width]);

  function giveHint() {
    const open = puzzle.words.filter((entry) => !foundSet.has(entry.word));
    if (open.length === 0) return;
    const shownFor = (word: string) => (reveal?.word === word ? reveal.count : 0);
    if (reveal && open.some((entry) => entry.word === reveal.word)) {
      const length = Array.from(reveal.word).length;
      if (reveal.count < length) {
        setReveal({ word: reveal.word, count: reveal.count + 1 });
        return;
      }
    }
    const pool = open.filter((entry) => shownFor(entry.word) < Array.from(entry.word).length);
    const pick = pool[Math.floor(Math.random() * pool.length)];
    if (!pick) return;
    setReveal({ word: pick.word, count: 1 });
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
    if (!("serviceWorker" in navigator)) return;
    const onChange = () => {
      if (!reloadOnUpdate.current) return;
      window.location.reload();
    };
    navigator.serviceWorker.addEventListener("controllerchange", onChange);
    return () => navigator.serviceWorker.removeEventListener("controllerchange", onChange);
  }, []);

  async function syncApp() {
    setSyncState("checking");
    if (!navigator.onLine) {
      setSyncState("offline");
      return;
    }
    if (!("serviceWorker" in navigator)) {
      setSyncState("current");
      return;
    }
    try {
      const registration = await navigator.serviceWorker.getRegistration();
      if (!registration) {
        setSyncState("current");
        return;
      }
      reloadOnUpdate.current = true;
      await registration.update();
      if (registration.installing || registration.waiting) {
        registration.waiting?.postMessage({ type: "SKIP_WAITING" });
        return;
      }
      reloadOnUpdate.current = false;
      setSyncState("current");
    } catch {
      reloadOnUpdate.current = false;
      setSyncState("offline");
    }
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
      <div className="column">
        <div className="topbar">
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
        {level === 1 && foundSet.size === 0 ? <p className="hint">Sleep oor die letters.</p> : null}
        <div className="words" aria-label="Woorde">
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
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={finish}
              onPointerCancel={finish}
            >
              <svg
                className="links"
                width={boardSize(puzzle.width, cell)}
                height={boardSize(puzzle.height, cell)}
                aria-hidden="true"
              >
                {path.slice(1).map((point, index) => {
                  const prev = path[index];
                  if (!prev) return null;
                  return (
                    <line
                      key={`${point.x}-${point.y}-${index}`}
                      x1={center(prev.x, cell)}
                      y1={center(prev.y, cell)}
                      x2={center(point.x, cell)}
                      y2={center(point.y, cell)}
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
        <p className="credit">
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
              <button type="button" className="sync" onClick={syncApp} disabled={syncState === "checking"}>
                Sync / update app
              </button>
              {syncState === "checking" ? <p className="sync-note">Checking…</p> : null}
              {syncState === "current" ? <p className="sync-note">Up to date</p> : null}
              {syncState === "offline" ? <p className="sync-note">No connection</p> : null}
            </div>
          </div>
        ) : null}
      </div>
    </main>
  );
}

function tileSize(columns: number): number {
  const width = Math.min(window.innerWidth, 420) - 40;
  return Math.max(44, Math.min(68, Math.floor((width - (columns - 1) * 8) / columns)));
}

function boardSize(count: number, cell: number): number {
  return count * cell + Math.max(0, count - 1) * 8;
}

function center(index: number, cell: number): number {
  return index * (cell + 8) + cell / 2;
}

function slot(point: Point, cell: number): { gridColumn: number; gridRow: number; width: number; height: number } {
  return {
    gridColumn: point.x + 1,
    gridRow: point.y + 1,
    width: cell,
    height: cell,
  };
}
