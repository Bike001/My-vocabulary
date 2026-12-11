"use client";
import { useEffect, useState, useRef, type TouchEvent } from "react";
import { createClient } from "@supabase/supabase-js";
import {
  BookOpen,
  House,
  Layers,
  Settings,
  Plus,
  Star,
  Volume2,
  ArrowRight,
  Search,
  ChevronRight,
  ChevronLeft,
  Pencil,
  Check,
  Cloud,
  HardDrive,
} from "lucide-react";
import {
  backup,
  blank,
  choices,
  empty,
  fields,
  key,
  makeCard,
  normalize,
  type Entry,
  type Library,
} from "../lib/library";
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publishable = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const client = url && publishable ? createClient(url, publishable) : null;
const navigation = [
  ["Home", House],
  ["My Vocabulary", BookOpen],
  ["Review", Layers],
  ["Settings", Settings],
] as const;
const labels = {
  term: "Word, phrase or idiom",
  context: "Original sentence",
  en: "English definition",
  zh: "Simplified Chinese",
  tw: "Traditional Chinese",
  type: "Part of speech",
  ipa: "American IPA",
  tag: "Tag",
  a: "Example 1",
  b: "Example 2",
  c: "Example 3",
};
const day = (time: string | number) => new Date(time).toDateString();
async function request(method = "GET", body?: unknown) {
  const session = (await client?.auth.getSession())?.data.session;
  const response = await fetch("/api/library", {
    method,
    cache: "no-store",
    headers: {
      "Content-Type": "application/json",
      ...(session ? { Authorization: "Bearer " + session.access_token } : {}),
    },
    body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw Error(result.error || "Request failed");
  return result;
}
export default function App() {
  const [screen, go] = useState("Home");
  const [data, setData] = useState<Library>(empty);
  const [revision, setRevision] = useState(-1);
  const [message, notify] = useState("");
  const [ai, setAi] = useState(false);
  const [progress, setProgress] = useState("");
  const [autoDefine, setAutoDefine] = useState(false);
  const [busy, setBusy] = useState(false);
  const [login, setLogin] = useState(false);
  const [id, select] = useState("");
  const [query, search] = useState("");
  const [tag, filter] = useState("");
  const [starred, star] = useState(false);
  const [now, tick] = useState(0);
  const [revealed, reveal] = useState(false);
  const [mode, setMode] = useState<"menu" | "scheduled" | "free">("menu");
  const [queue, setQueue] = useState<string[]>([]);
  const [position, setPosition] = useState(0);
  const [practiceTag, setPracticeTag] = useState("");
  const [practiceFavorites, setPracticeFavorites] = useState(false);
  const [randomOrder, setRandomOrder] = useState(false);
  const [incoming, preview] = useState<Library & { textOnly?: boolean }>();
  const swipe = useRef<{ id: number; x: number; y: number; horizontal: boolean } | null>(null);
  const suppressTap = useRef(false);
  const [drag, setDrag] = useState(0);
  const [dragging, setDragging] = useState(false);
  const lock = useRef(false);
  const epoch = useRef(0);
  const { cards, script, goal, prompt } = data;
  const selected = cards.find((c) => c.id === id);
  function navigate(name: string, nextId = "") {
    go(name);
    setMode("menu");
    setQueue([]);
    setPosition(0);
    select(nextId);
    reveal(false);
    notify("");
    preview(undefined);
    tick(Date.now());
    if (name === "My Vocabulary") {
      search("");
      filter("");
      star(false);
    }
    window.scrollTo(0, 0);
  }
  async function refresh() {
    const before = ++epoch.current;
    try {
      const result = await request();
      if (before !== epoch.current || lock.current) return;
      setData(result.content);
      setRevision(result.revision);
      setAi(result.ai);
      setLogin(false);
      tick(Date.now());
      notify("");
    } catch (e) {
      if (before === epoch.current) {
        notify((e as Error).message);
        if (client) setLogin(true);
      }
    }
  }
  useEffect(() => {
    if (
      screen === "Edit" ||
      screen === "Add Word" ||
      screen === "Review" ||
      incoming ||
      login
    )
      return;
    const check = () => {
      if (!lock.current && !document.hidden) void refresh();
    };
    check();
    const timer = setInterval(check, 30000);
    window.addEventListener("focus", check);
    return () => {
      ++epoch.current;
      clearInterval(timer);
      window.removeEventListener("focus", check);
    };
  }, [screen, incoming, login]);
  useEffect(() => {
    if (screen !== "Review") return;
    const timer = setInterval(() => tick(Date.now()), 250);
    return () => clearInterval(timer);
  }, [screen, revealed]);
  async function transaction(task: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    epoch.current++;
    setBusy(true);
    notify("");
    try {
      await task();
    } catch (e) {
      notify((e as Error).message);
    } finally {
      lock.current = false;
      setProgress("");
      setBusy(false);
    }
  }
  async function save(next: Library, base = revision) {
    const result = await request("PUT", { revision: base, content: next });
    setRevision(result.revision);
    setData(next);
    tick(Date.now());
    return result.revision as number;
  }
  const replace = (card: Entry) => ({
    ...data,
    cards: cards.map((c) => (c.id === card.id ? card : c)),
  });
  const missing = (card: Entry) =>
    !card.en.trim() || !card.zh.trim() || !card.tw.trim();
  async function generateAll(
    entries: Entry[],
    collection: Library,
    base: number,
    replaceDefinitions = false,
  ) {
    for (const [index, card] of entries.entries()) {
      setProgress(
        "Generating definitions · " +
          (index + 1) +
          " of " +
          entries.length +
          " · " +
          card.term,
      );
      const { generated, source } = await request("POST", {
        action: "generate",
        term: card.term,
        context: card.context,
      });
      const updated = { ...card };
      for (const k of Object.keys(generated) as (keyof typeof blank)[])
        if (
          !updated[k].trim() ||
          (replaceDefinitions && ["en", "zh", "tw"].includes(k))
        )
          updated[k] = generated[k];
      if (
        replaceDefinitions ||
        (!card.en.trim() && !card.zh.trim() && !card.tw.trim())
      )
        updated.definitionSource = source;
      collection = {
        ...collection,
        cards: collection.cards.map((c) => (c.id === card.id ? updated : c)),
      };
      base = await save(collection, base);
    }
  }
  function submit(form: HTMLFormElement) {
    const raw = Object.fromEntries(new FormData(form));
    if (login) {
      void transaction(async () => {
        const result = await client!.auth.signInWithPassword({
          email: String(raw.email),
          password: String(raw.password),
        });
        if (result.error) throw result.error;
        setLogin(false);
      });
      return;
    }
    void transaction(async () => {
      const values = fields.parse(raw);
      const duplicate = cards.find(
        (c) => c.id !== id && key(c) === key(values),
      );
      if (duplicate) {
        navigate("Detail", duplicate.id);
        notify(
          "Already saved. Use a different original sentence for another sense.",
        );
        return;
      }
      const updated = selected ? { ...selected, ...values } : makeCard(values);
      if (
        selected &&
        (["term", "context", "en", "zh", "tw"] as const).some(
          (k) => selected[k] !== values[k],
        )
      )
        delete updated.definitionSource;
      const next = selected
        ? replace(updated)
        : { ...data, cards: [updated, ...cards] };
      const base = await save(next);
      navigate("Detail", updated.id);
      if (ai && !selected && missing(updated))
        await generateAll([updated], next, base);
    });
  }
  const chinese = (c: Entry) => c[script] || c.zh || c.tw;
  const complete = (c: Entry) => !!(c.en.trim() || chinese(c).trim());
  const due = cards
    .filter((c) => !c.done && complete(c) && Date.parse(c.schedule.due) <= now)
    .sort(
      (a, b) =>
        Number(!a.schedule.reps) - Number(!b.schedule.reps) ||
        Date.parse(a.schedule.due) - Date.parse(b.schedule.due),
    );
  const next = cards
    .filter(c => !c.done && complete(c))
    .map((c) => Date.parse(c.schedule.due))
    .sort((a, b) => a - b)[0];
  const count = cards.reduce(
    (n, c) => n + c.history.filter((e) => day(e.time) === day(now)).length,
    0,
  );
  const review = screen === "Review";
  const practiceCards = cards.filter(c => complete(c) && (!practiceTag || c.tag === practiceTag) && (!practiceFavorites || c.fav));
  const card = review ? (mode === "menu" ? undefined : cards.find(c => c.id === queue[position])) : selected;
  function startReview(kind: "scheduled" | "free") {
    const ids = (kind === "scheduled" ? due : practiceCards).map(c => c.id);
    if (kind === "free" && randomOrder) {
      for (let i = ids.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [ids[i], ids[j]] = [ids[j], ids[i]];
      }
    }
    setQueue(ids);
    setPosition(0);
    reveal(false);
    setMode(kind);
  }
  function moveCard(offset: number) {
    setPosition(p => Math.max(0, Math.min(queue.length, p + offset)));
    reveal(false);
  }
  function swipeStart(e: TouchEvent<HTMLElement>) {
    suppressTap.current = false;
    swipe.current = null;
    if (!review || busy || e.touches.length !== 1) return;
    const t = e.touches[0];
    swipe.current = { id: t.identifier, x: t.clientX, y: t.clientY, horizontal: false };
  }
  function swipeMove(e: TouchEvent<HTMLElement>) {
    const start = swipe.current;
    if (!start) return;
    if (e.touches.length !== 1) { swipeEnd(e, true); return; }
    const t = e.touches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (!start.horizontal) {
      if (Math.abs(dy) > 15 && Math.abs(dy) > Math.abs(dx) * 1.3) { swipe.current = null; return; }
      if (Math.abs(dx) < 3 || Math.abs(dx) < Math.abs(dy)) return;
      start.horizontal = true;
      suppressTap.current = true;
      setDragging(true);
    }
    setDrag(dx > 0 && position === 0 ? dx * 0.25 : dx);
  }
  function swipeEnd(e: TouchEvent<HTMLElement>, cancelled = false) {
    const start = swipe.current;
    swipe.current = null;
    setDragging(false);
    setDrag(0);
    if (!start || cancelled || busy) return;
    const t = Array.from(e.changedTouches).find(t => t.identifier === start.id);
    if (!t) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy)) return;
    suppressTap.current = true;
    if (dx < 0) moveCard(1);
    else if (position > 0) moveCard(-1);
  }
  function reviewAgain(c: Entry) {
    void transaction(async () => {
      await save(replace({...c, done: false, schedule: {...c.schedule, due: new Date().toISOString()}}));
      notify("Word added to scheduled review.");
    });
  }
  function markDone(c: Entry) {
    void transaction(async () => {
      await save(replace({...c, done: true}));
      if (review) {
        setQueue(q => q.filter(id => id !== c.id));
        setPosition(p => queue.slice(0, p).filter(id => id !== c.id).length);
        reveal(false);
      }
      notify("Word marked as done.");
    });
  }
  const visible = cards.filter(
    (c) =>
      (!starred || c.fav) &&
      (!tag || c.tag === tag) &&
      normalize([c.term, c.en, c.zh, c.tw, c.tag].join(" ")).includes(
        normalize(query),
      ),
  );
  const missingVisible = visible.filter(missing);
  function listen(c: Entry) {
    if (!window.speechSynthesis)
      return notify("Speech unavailable in this browser.");
    const speech = new SpeechSynthesisUtterance(c.term);
    speech.lang = "en-US";
    speech.onerror = () =>
      notify("Speech unavailable. Check your device voices.");
    speechSynthesis.cancel();
    speechSynthesis.speak(speech);
  }
  function favorite(c: Entry) {
    return (
      <button
        className="icon"
        aria-label={"Favorite " + c.term}
        aria-pressed={c.fav}
        onClick={() =>
          transaction(async () => {
            await save(replace({ ...c, fav: !c.fav }));
          })
        }
      >
        <Star
          size={20}
          color={c.fav ? "#c58516" : "currentColor"}
          fill={c.fav ? "#ffc75b" : "none"}
        />
      </button>
    );
  }
  function rows(items: Entry[]) {
    return (
      <section className="paper divide-y divide-slate-100">
        {items.map((c) => (
          <div className="flex items-center gap-2" key={c.id}>
            <button
              className="entry grow min-w-0 text-left"
              onClick={() => navigate("Detail", c.id)}
            >
              <strong>{c.term}</strong>
              <small>
                {[c.type, chinese(c) || c.en || "Needs a definition"]
                  .filter(Boolean)
                  .join(" · ")}
              </small>
            </button>
            {c.tag && <small className="hidden sm:block">{c.tag}</small>}
            {favorite(c)}
          </div>
        ))}
      </section>
    );
  }
  function download() {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(
      new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
    );
    link.download = "my-vocabulary.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  const seen = new Set(cards.flatMap((c) => [key(c), c.id]));
  const additions =
    incoming?.cards.filter((c) => {
      if (seen.has(c.id) || seen.has(key(c))) return false;
      seen.add(c.id);
      seen.add(key(c));
      return true;
    }) || [];
  const ready = revision >= 0 && !login;
  return (
    <fieldset disabled={busy} className="min-w-0">
      <header>
        <div className="shell flex items-center justify-between flex-wrap gap-2">
          <div className="brand">
            <span>V</span>My Vocabulary
          </div>
          {ready && (
            <>
              <nav>
                {navigation.map(([name, Icon]) => (
                  <button
                    key={name}
                    aria-current={screen === name ? "page" : undefined}
                    onClick={() => navigate(name)}
                  >
                    <Icon size={17} />
                    {name}
                  </button>
                ))}
              </nav>
              <button className="primary" onClick={() => navigate("Add Word")}>
                <Plus size={18} /> Add Word
              </button>
            </>
          )}
        </div>
      </header>
      <main className="grid gap-5">
        {message && (
          <div
            role="alert"
            className="rounded-xl bg-amber-50 text-amber-950 p-4"
          >
            {message}{" "}
            <button
              onClick={() => {
                navigate("Home");
                void refresh();
              }}
            >
              Reload
            </button>
          </div>
        )}
        {busy && <small role="status">{progress || "Saving…"}</small>}
        {login ? (
          <form
            className="paper grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              submit(e.currentTarget);
            }}
          >
            <h1>Owner sign-in</h1>
            <label>
              Email
              <input name="email" type="email" required />
            </label>
            <label>
              Password
              <input type="password" name="password" required />
            </label>
            <button className="primary">Sign in</button>
          </form>
        ) : !ready ? (
          !message && <p>Opening your vocabulary…</p>
        ) : (
          <>
            {screen === "Home" && (
              <>
                <div className="flex justify-between items-center">
                  <div>
                    <small>
                      {new Date(now).toLocaleDateString("en-US", {
                        weekday: "long",
                        month: "long",
                        day: "numeric",
                      })}
                    </small>
                    <h1>Today</h1>
                  </div>
                  <small className="inline-flex items-center gap-2">
                    {client ? <Cloud size={16} /> : <HardDrive size={16} />}
                    {client ? "Synced" : "On this Mac"}
                  </small>
                </div>
                <section className="hero flex items-center justify-between gap-2">
                  <div>
                    <p>Daily review</p>
                    <h1>
                      {due.length
                        ? due.length +
                          " card" +
                          (due.length === 1 ? "" : "s") +
                          " ready"
                        : next
                          ? "All caught up"
                          : "Build your deck"}
                    </h1>
                    {!due.length && next && (
                      <p>Next review {new Date(next).toLocaleString()}</p>
                    )}
                    <button
                      onClick={() =>
                        navigate(cards.length ? "Review" : "Add Word")
                      }
                    >
                      {due.length
                        ? "Start review"
                        : cards.length
                          ? "Free practice"
                          : "Add your first word"}
                      <ArrowRight size={17} />
                    </button>
                  </div>
                  <div
                    className="ring"
                    style={{
                      background:
                        "conic-gradient(#b8ffdf " +
                        Math.min(100, (count / goal) * 100) +
                        "%,#ffffff38 0)",
                    }}
                  >
                    <div>
                      <b>
                        {count}/{goal}
                      </b>
                      Daily goal
                    </div>
                  </div>
                </section>
                <div className="flex justify-between items-center">
                  <h2>Recently added</h2>
                  <button onClick={() => navigate("My Vocabulary")}>
                    View all <ChevronRight size={16} />
                  </button>
                </div>
                {cards.length ? (
                  rows(cards.slice(0, 5))
                ) : (
                  <section className="paper grid gap-3">
                    <h2>Start with a word you’ve seen today</h2>
                    <p>
                      Add a word, phrase or idiom with its original sentence. A
                      definition makes it ready for review.
                    </p>
                    <button
                      className="soft justify-self-start"
                      onClick={() => navigate("Settings")}
                    >
                      Import vocabulary
                    </button>
                  </section>
                )}
              </>
            )}
            {screen === "My Vocabulary" && (
              <>
                <h1>My Vocabulary</h1>
                <div className="flex items-center gap-2">
                  <Search size={20} />
                  <input
                    aria-label="Search"
                    type="search"
                    value={query}
                    placeholder="Search words, meanings or tags"
                    onChange={(e) => search(e.target.value)}
                  />
                </div>
                <div className="flex gap-2 flex-wrap items-center">
                  <select
                    aria-label="Tag"
                    className="w-auto!"
                    value={tag}
                    onChange={(e) => filter(e.target.value)}
                  >
                    <option value="">All tags</option>
                    {Array.from(
                      new Set(cards.map((c) => c.tag).filter(Boolean)),
                    ).map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>
                  <button
                    className={starred ? "soft" : ""}
                    onClick={() => star(!starred)}
                  >
                    ★ Favorites
                  </button>
                  <button onClick={() => navigate(screen)}>Clear</button>
                </div>
                {missingVisible.length > 0 &&
                  (ai ? (
                    <button
                      className="soft"
                      onClick={() =>
                        transaction(() =>
                          generateAll(missingVisible, data, revision),
                        )
                      }
                    >
                      Generate missing definitions ({missingVisible.length})
                    </button>
                  ) : (
                    <small>
                      Set OPENAI_API_KEY in .env.local and restart the app to
                      generate English and Chinese definitions automatically.
                    </small>
                  ))}
                {ai && visible.length > 0 && (
                  <button
                    className="soft"
                    onClick={() => {
                      if (
                        window.confirm(
                          "Replace English and Chinese definitions for all " +
                            visible.length +
                            " displayed cards using the OpenAI API? This uses one paid request per card.",
                        )
                      )
                        void transaction(() =>
                          generateAll(visible, data, revision, true),
                        );
                    }}
                  >
                    Regenerate definitions with OpenAI ({visible.length})
                  </button>
                )}
                {visible.length ? (
                  <><h2>Not Done ({visible.filter(c => !c.done).length})</h2>{rows(visible.filter(c => !c.done))}<h2>Done ({visible.filter(c => c.done).length})</h2>{rows(visible.filter(c => c.done))}</>
                ) : (
                  <p>
                    {cards.length
                      ? "No matches. Try clearing your filters."
                      : "Your collection is empty."}
                  </p>
                )}
              </>
            )}
            {(screen === "Add Word" || screen === "Edit") && (
              <>
                <h1>{selected ? "Edit card" : "Add Word"}</h1>
                <form
                  className="paper grid gap-4"
                  key={id}
                  onSubmit={(e) => {
                    e.preventDefault();
                    submit(e.currentTarget);
                  }}
                >
                  {(Object.keys(labels) as (keyof typeof blank)[]).map((k) => (
                    <label key={k}>
                      {labels[k]}
                      <input
                        name={k}
                        required={k === "term"}
                        maxLength={k === "term" ? 200 : 5000}
                        defaultValue={selected?.[k]}
                        placeholder={
                          k === "term" ? "e.g. on the same page" : ""
                        }
                      />
                      {k === "context" && (
                        <small>
                          {ai
                            ? "Leave meanings blank to generate a new card after saving."
                            : "Enter a meaning below to enable review. You can also save now and finish later."}
                        </small>
                      )}
                    </label>
                  ))}
                  <div className="flex gap-2">
                    <button className="primary">Save card</button>
                    <button
                      type="button"
                      onClick={() => navigate(selected ? "Detail" : "Home", id)}
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              </>
            )}
            {review && !card && (
              <section className="paper grid gap-4">
                <h1>{mode === "menu" ? "Review" : "Session complete"}</h1>
                <p>{cards.length} saved words · {due.length} due</p>
                {mode !== "menu" && <p>{queue.length} cards in this session.</p>}
                <h2>Scheduled review</h2>
                {!due.length && <p>{next ? "All caught up. Next review " + new Date(next).toLocaleString() : "No reviewable words yet."}</p>}
                <button className="primary" disabled={!due.length} onClick={() => startReview("scheduled")}>Start scheduled review</button>
                <h2>Free practice</h2>
                <p>Practice without changing your review schedule.</p>
                <label>Tag<select value={practiceTag} onChange={e => setPracticeTag(e.target.value)}>
                  <option value="">All tags</option>
                  {Array.from(new Set(cards.map(c => c.tag).filter(Boolean))).map(t => <option key={t}>{t}</option>)}
                </select></label>
                <label>Favorites only <input type="checkbox" checked={practiceFavorites} onChange={e => setPracticeFavorites(e.target.checked)} /></label>
                <label>Random order <input type="checkbox" checked={randomOrder} onChange={e => setRandomOrder(e.target.checked)} /></label>
                <button className="soft" disabled={!practiceCards.length} onClick={() => startReview("free")}>Start free practice ({practiceCards.length})</button>
                <button onClick={() => navigate("Home")}>Back to Home</button>
              </section>
            )}
            {(review || screen === "Detail") && card && (
              <>
                <div className="flex justify-between items-center">
                  {review ? (
                    <>
                      <button onClick={() => navigate("Home")}>
                        ‹ End review
                      </button>
                      <small>{mode === "free" ? "Free practice" : "Scheduled"} · {position + 1} of {queue.length} · {due.length} due</small>
                    </>
                  ) : (
                    <>
                      <button onClick={() => navigate("My Vocabulary")}>
                        ‹ My Vocabulary
                      </button>
                      {favorite(card)}
                      <button onClick={() => navigate("Edit", card.id)}>
                        <Pencil size={16} /> Edit
                      </button>
                    </>
                  )}
                </div>
                <div style={{ position: "relative" }}>
                <section
                  className="paper study grid gap-4 text-center"
                  style={review ? {
                    paddingInline: 48,
                    touchAction: "pan-y pinch-zoom",
                    transform: `translateX(${drag}px)`,
                    transition: dragging ? "none" : "transform 180ms ease-out",
                    userSelect: "none",
                    WebkitUserSelect: "none",
                  } : undefined}
                  onTouchStart={swipeStart}
                  onTouchMove={swipeMove}
                  onTouchEnd={e => swipeEnd(e)}
                  onTouchCancel={e => swipeEnd(e, true)}
                  onClickCapture={e => {
                    if (suppressTap.current) {
                      suppressTap.current = false;
                      e.preventDefault();
                      e.stopPropagation();
                    }
                  }}
                  onClick={e => {
                    if (!review || (e.target as HTMLElement).closest("button, a, input")) return;
                    if (suppressTap.current) { suppressTap.current = false; return; }
                    if (!revealed) { tick(Date.now()); reveal(true); }
                  }}
                >
                  {review && <small>Swipe left for next · right for previous</small>}
                  <small>{card.tag}</small>
                  <h1>
                    {!review || revealed
                      ? card.term
                      : (prompt === "zh" ? chinese(card) : card[prompt]) ||
                        card.term}
                  </h1>
                  {(!review || revealed || prompt === "term") && (
                    <div>
                      {card.type} {card.ipa}{" "}
                      <button onClick={() => listen(card)}>
                        <Volume2 size={18} /> Listen
                      </button>
                    </div>
                  )}
                  {review && !revealed ? (
                    <button
                      className="primary"
                      onClick={() => {
                        tick(Date.now());
                        reveal(true);
                      }}
                    >
                      Show answer
                    </button>
                  ) : (
                    <>
                      <h2>{chinese(card)}</h2>
                      <p>{card.en}</p>
                      {!review && card.definitionSource && (
                        <small>
                          Definitions from OpenAI ·{" "}
                          {card.definitionSource.model} ·{" "}
                          {new Date(
                            card.definitionSource.generatedAt,
                          ).toLocaleDateString()}
                        </small>
                      )}
                      {card.context && (
                        <blockquote>“{card.context}”</blockquote>
                      )}
                      <ol className="list-decimal text-left pl-6 space-y-2">
                        {[card.a, card.b, card.c]
                          .filter(Boolean)
                          .map((s, i) => (
                            <li key={i}>{s}</li>
                          ))}
                      </ol>
                      {!review && (
                        <>
                          {!complete(card) && (
                            <p>Add a definition to enable review.</p>
                          )}
                          {ai && (
                            <button
                              onClick={() =>
                                transaction(() =>
                                  generateAll([card], data, revision),
                                )
                              }
                            >
                              Generate missing fields
                            </button>
                          )}
                          <small>
                            {card.history.length} reviews{" "}
                            {complete(card) &&
                              " · " +
                                (Date.parse(card.schedule.due) <= now
                                  ? "Ready now"
                                  : "Due " +
                                    new Date(
                                      card.schedule.due,
                                    ).toLocaleString())}
                          </small>
                        </>
                      )}
                    </>
                  )}
                </section>
                {review && ([-1, 1] as const).map(direction => (
                  <button
                    key={direction}
                    className="soft"
                    aria-label={direction < 0 ? "Previous card" : position + 1 === queue.length ? "Finish review" : "Next card"}
                    disabled={busy || (direction < 0 && position === 0)}
                    onClick={() => moveCard(direction)}
                    style={{
                      position: "absolute", top: "50%",
                      ...(direction < 0 ? { left: 4 } : { right: 4 }),
                      transform: "translateY(-50%)", zIndex: 2,
                      width: 44, height: 44, padding: 0, borderRadius: "50%",
                      boxShadow: "0 2px 8px #19194318",
                    }}
                  >
                    {direction < 0 ? <ChevronLeft size={25} /> : <ChevronRight size={25} />}
                  </button>
                ))}
                </div>
                {review && !card.done && complete(card) && (
                  <button className="soft w-full" disabled={busy} onClick={() => markDone(card)}><Check size={18} /> Done</button>
                )}
                {review && card.done && <small className="text-center">✓ Done</small>}
                {review && mode === "free" && <button onClick={() => reviewAgain(card)}>Review again now</button>}
                {!review && complete(card) && <button className="soft" onClick={() => reviewAgain(card)}>{card.done ? "Move back to review" : "Review again now"}</button>}
                {!review && !card.done && complete(card) && <button className="soft" onClick={() => markDone(card)}>✓ Done</button>}
                {!review && card.done && <p>Done · Excluded from scheduled review</p>}
                {review && mode === "scheduled" && revealed && !card.done && Date.parse(card.schedule.due) > now && <p>This card is not due yet. Use Next or wait until its scheduled time.</p>}
                {review && mode === "scheduled" && revealed && !card.done && Date.parse(card.schedule.due) <= now && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {choices(card, new Date(now)).map(
                      ({ rating, interval }) => (
                        <button
                          className="soft flex-col"
                          key={rating}
                          onClick={() =>
                            transaction(async () => {
                              const time = new Date();
                              if (Date.parse(card.schedule.due) > +time) return;
                              const { schedule } = choices(card, time)[
                                rating - 1
                              ];
                              await save(
                                replace({
                                  ...card,
                                  schedule,
                                  history: [
                                    ...card.history,
                                    {
                                      id: crypto.randomUUID(),
                                      time: time.toISOString(),
                                      rating,
                                      schedule,
                                    },
                                  ],
                                }),
                              );
                              if (rating === 1) setQueue(q => [...q, card.id]);
                              setPosition(p => p + 1);
                              reveal(false);
                            })
                          }
                        >
                          {["Again", "Hard", "Good", "Easy"][rating - 1]}
                          <small>{interval}</small>
                        </button>
                      ),
                    )}
                  </div>
                )}
              </>
            )}
            {screen === "Settings" && (
              <>
                <h1>Settings</h1>
                <section className="paper grid gap-4">
                  <h2>Learning</h2>
                  <label>
                    Daily review goal
                    <select
                      value={goal}
                      onChange={(e) =>
                        transaction(async () => {
                          await save({ ...data, goal: +e.target.value });
                        })
                      }
                    >
                      {Array.from(new Set([5, 10, 15, 20, 30, goal])).map(
                        (n) => (
                          <option key={n} value={n}>
                            {n} cards
                          </option>
                        ),
                      )}
                    </select>
                  </label>
                  <label>
                    Chinese script
                    <select
                      value={script}
                      onChange={(e) =>
                        transaction(async () => {
                          await save({
                            ...data,
                            script: e.target.value as Library["script"],
                          });
                        })
                      }
                    >
                      <option value="zh">Simplified 简体</option>
                      <option value="tw">Traditional 繁體</option>
                    </select>
                  </label>
                  <label>
                    Front of card
                    <select
                      value={prompt}
                      onChange={(e) =>
                        transaction(async () => {
                          await save({
                            ...data,
                            prompt: e.target.value as Library["prompt"],
                          });
                        })
                      }
                    >
                      <option value="term">English term</option>
                      <option value="zh">Chinese meaning</option>
                      <option value="en">English definition</option>
                    </select>
                  </label>
                </section>
                <section className="paper grid gap-4">
                  <h2>Vocabulary data</h2>
                  <small>
                    {cards.length} entries ·{" "}
                    {client ? "Supabase" : "Local SQLite"} ·{" "}
                    {ai ? "AI enabled" : "Manual entry"}
                  </small>
                  <button className="soft" onClick={download}>
                    Export vocabulary (.json)
                  </button>
                  <label>
                    Import vocabulary
                    <small>
                      TXT with one word or phrase per line, or a JSON backup.
                    </small>
                    <input
                      type="file"
                      accept=".txt,.json,text/plain,application/json"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const input = e.currentTarget;
                        preview(undefined);
                        setAutoDefine(ai);
                        const textOnly = /\.txt$/i.test(file.name);
                        try {
                          const content = await file.text();
                          if (input.files?.[0] !== file || !input.isConnected)
                            return;
                          if (textOnly) {
                            const terms = content
                              .split(/\r\n?|\n/)
                              .map((line) => line.trim())
                              .filter(Boolean);
                            if (
                              !terms.length ||
                              terms.some(
                                (term) =>
                                  term.length > 200 || term.includes("\0"),
                              )
                            ) {
                              throw Error("Invalid word list");
                            }
                            preview({
                              ...empty,
                              textOnly,
                              cards: terms.map((term) =>
                                makeCard({ ...blank, term }),
                              ),
                            });
                          } else {
                            preview(backup(JSON.parse(content)));
                          }
                          notify("");
                        } catch {
                          input.value = "";
                          notify(
                            textOnly
                              ? "Use a nonempty TXT file with one word or phrase per line, up to 200 characters each."
                              : "Choose a valid My Vocabulary JSON backup.",
                          );
                        }
                      }}
                    />
                  </label>
                  {incoming && (
                    <>
                      <p>
                        {additions.length} new ·{" "}
                        {incoming.cards.length - additions.length} duplicates
                        skipped.{" "}
                        {incoming.textOnly
                          ? ai
                            ? "Existing cards will be skipped."
                            : "Add definitions after import to enable review."
                          : cards.length
                            ? "Keep current preferences."
                            : "Use imported preferences."}
                      </p>
                      {additions.length > 0 && (
                        <p>
                          {additions
                            .slice(0, 8)
                            .map((c) => c.term)
                            .join(" · ")}
                          {additions.length > 8 && " …"}
                        </p>
                      )}
                      {ai && incoming.textOnly && additions.length > 0 && (
                        <label className="flex items-center gap-2">
                          <input
                            className="w-auto! mt-0!"
                            type="checkbox"
                            checked={autoDefine}
                            onChange={(e) => setAutoDefine(e.target.checked)}
                          />
                          Generate English and Chinese definitions after import
                          ({additions.length} API requests)
                        </label>
                      )}
                      <button
                        disabled={incoming.textOnly && !additions.length}
                        className="primary"
                        onClick={() =>
                          transaction(async () => {
                            const next = {
                              ...(cards.length || incoming.textOnly
                                ? data
                                : incoming),
                              cards: [...additions, ...cards],
                            };
                            const base = await save(next);
                            navigate("My Vocabulary");
                            if (ai && incoming.textOnly && autoDefine)
                              await generateAll(additions, next, base);
                          })
                        }
                      >
                        <Check size={18} /> {ai && incoming.textOnly && autoDefine ? "Import & Generate" : "Confirm import"}
                      </button>
                    </>
                  )}
                  {client && (
                    <button
                      onClick={async () => {
                        await client.auth.signOut();
                        window.location.reload();
                      }}
                    >
                      Sign out
                    </button>
                  )}
                </section>
              </>
            )}
          </>
        )}
      </main>
    </fieldset>
  );
}
