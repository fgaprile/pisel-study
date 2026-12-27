// Civics story path: app shell. No framework, no dependencies.
// Everything readable comes from content.enc, which is decrypted on this device.
import { decrypt, decryptWithKey, exportKey, importKey } from "./crypto.js";
import { nextState, isLearned, isDue } from "./progress.js";

const KEY_SLOT = "csp:key";
const STATE_SLOT = "csp:state";
const app = document.getElementById("app");

let content = null; // decrypted bundle
let state = loadState();
let stopSpeaking = () => {};

// ---------- small helpers ----------

function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v == null) continue;
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, "");
    else el.setAttribute(k, v);
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

/** Replaces an element's children. The native replaceChildren turns null and arrays into text, so use this. */
function fill(el, ...kids) {
  el.replaceChildren(...kids.flat(Infinity).filter((k) => k != null && k !== false).map((k) => (k.nodeType ? k : document.createTextNode(String(k)))));
}

function loadState() {
  try {
    const s = JSON.parse(localStorage.getItem(STATE_SLOT));
    if (s && typeof s === "object") return { lang: "en", marks: {}, place: {}, ...s };
  } catch {}
  return { lang: "en", marks: {}, place: {} };
}
function saveState() {
  try {
    localStorage.setItem(STATE_SLOT, JSON.stringify(state));
  } catch {}
}

const T = {
  en: {
    unlock: "Unlock", pass: "Passphrase", wrong: "That passphrase did not work. Check it and try again.",
    stories: "Stories", review: "Review", due: (n) => (n === 1 ? "1 question due" : `${n} questions due`),
    nothingDue: "Nothing due right now.", start: "Start", back: "Home", listen: "Listen", stop: "Stop",
    sayIt: "Say it aloud", reveal: "Show the answer", sayThis: "Say this", others: "Other accepted answers",
    knew: "Knew it", almost: "Almost", missed: "Missed it", again: "Try again",
    learned: (a, b) => `${a} of ${b} learned`, minutes: "About 2 minutes",
    englishNote: "Say your answer in English. The interview is in English.",
    showEn: "EN", hideEn: "Hide EN", lock: "Lock this device",
    footer: "The official USCIS list decides what is a correct answer. This is a study aid, not legal advice.",
    done: "That is all for now.", left: (n) => `${n} left`,
  },
  it: {
    unlock: "Sblocca", pass: "Passphrase", wrong: "Passphrase non corretta. Controlla e riprova.",
    stories: "Storie", review: "Ripasso", due: (n) => (n === 1 ? "1 domanda da ripassare" : `${n} domande da ripassare`),
    nothingDue: "Niente da ripassare adesso.", start: "Inizia", back: "Home", listen: "Ascolta", stop: "Ferma",
    sayIt: "Rispondi ad alta voce", reveal: "Mostra la risposta", sayThis: "Di' questo", others: "Altre risposte accettate",
    knew: "La sapevo", almost: "Quasi", missed: "Non la sapevo", again: "Riprova",
    learned: (a, b) => `${a} su ${b} imparate`, minutes: "Circa 2 minuti",
    englishNote: "Rispondi in inglese. L'intervista è in inglese.",
    showEn: "EN", hideEn: "Nascondi EN", lock: "Blocca questo dispositivo",
    footer: "L'elenco ufficiale USCIS decide qual è la risposta corretta. Questo è un aiuto per lo studio, non una consulenza legale.",
    done: "Per ora è tutto.", left: (n) => `${n} da fare`,
  },
};
const t = () => T[state.lang];

function langToggle(onChange) {
  const btn = (code, label) =>
    h("button", { type: "button", "aria-pressed": String(state.lang === code), onclick: () => {
      if (state.lang === code) return;
      state.lang = code;
      saveState();
      document.documentElement.lang = code;
      onChange();
    } }, label);
  return h("div", { class: "seg", role: "group", "aria-label": "Language" }, btn("en", "English"), btn("it", "Italiano"));
}

function questionOf(id) {
  return content.questions.find((q) => q.id === id);
}
function storyIdsOfQuestion(id) {
  return questionOf(id).story;
}

// ---------- unlock ----------

async function start() {
  document.documentElement.lang = state.lang;
  let text;
  try {
    const res = await fetch("content.enc", { cache: "no-cache" });
    if (!res.ok) throw new Error(String(res.status));
    text = await res.text();
  } catch {
    fill(app, h("h1", {}, "Study path"), h("p", { class: "error" }, "Could not load. Check your connection and reload."));
    return;
  }
  const saved = localStorage.getItem(KEY_SLOT);
  if (saved) {
    try {
      content = await decryptWithKey(text, await importKey(saved));
      return route();
    } catch {
      localStorage.removeItem(KEY_SLOT); // passphrase was changed, or the key is stale
    }
  }
  showPass(text);
}

function showPass(text) {
  const input = h("input", { type: "password", id: "pass", autocomplete: "current-password", autocapitalize: "none", autocorrect: "off", spellcheck: "false", "aria-label": "Passphrase", required: true });
  const msg = h("p", { class: "error", role: "alert" });
  const go = h("button", { class: "primary", type: "submit" }, "Unlock");
  const form = h("form", { class: "pass", onsubmit: async (e) => {
    e.preventDefault();
    msg.textContent = "";
    go.disabled = true;
    go.textContent = "…";
    try {
      const { value, key } = await decrypt(text, input.value.trim());
      content = value;
      localStorage.setItem(KEY_SLOT, await exportKey(key));
      route();
    } catch {
      msg.textContent = T.en.wrong;
      go.disabled = false;
      go.textContent = "Unlock";
      input.select();
    }
  } }, input, go, msg);
  fill(app, h("h1", {}, "Study path"), h("p", { class: "muted" }, "Enter the passphrase you were given. It is remembered on this device."), form);
  input.focus();
}

// ---------- routing ----------

window.addEventListener("hashchange", () => content && route());

function route() {
  stopSpeaking();
  const [, view, arg] = location.hash.split("/");
  if (view === "story" && content.stories[arg]) return showStory(Number(arg));
  if (view === "review") return showReview();
  showHome();
  window.scrollTo(0, 0);
}

// ---------- home ----------

function dueIds() {
  const known = new Set(Object.keys(content.stories).flatMap((n) => content.stories[n].en.blocks.filter((b) => b.type === "q").map((b) => b.id)));
  return Object.entries(state.marks)
    .filter(([id, m]) => known.has(Number(id)) && isDue(m, Date.now()))
    .sort((a, b) => a[1].due - b[1].due)
    .map(([id]) => Number(id));
}

function showHome() {
  const due = dueIds();
  const storyCards = Object.keys(content.stories).sort((a, b) => a - b).map((n) => {
    const story = content.stories[n];
    const ids = story.en.blocks.filter((b) => b.type === "q").map((b) => b.id);
    const learned = ids.filter((id) => isLearned(state.marks[id])).length;
    const title = (story[state.lang] ?? story.en).title;
    return h("a", { class: "card link", href: `#/story/${n}` },
      h("div", { class: "muted" }, `${state.lang === "it" ? "Storia" : "Story"} ${n} · ${t().minutes}`),
      h("div", { class: "question" }, title),
      h("div", { class: "bar", role: "img", "aria-label": t().learned(learned, ids.length) }, h("span", { style: `width:${Math.round((learned / ids.length) * 100)}%` })),
      h("div", { class: "muted" }, t().learned(learned, ids.length)));
  });
  fill(app, 
    h("div", { class: "topbar" }, h("h1", {}, state.lang === "it" ? "Percorso di storia" : "Civics story path"), langToggle(showHome)),
    h("h2", {}, t().review),
    h("div", { class: "card" },
      h("p", {}, due.length ? t().due(due.length) : t().nothingDue),
      due.length ? h("a", { class: "btn primary", href: "#/review" }, t().start) : null),
    h("h2", {}, t().stories),
    storyCards,
    h("p", { class: "muted" }, t().footer),
    h("p", { class: "muted" }, `Content built ${content.built}. `,
      h("button", { class: "link muted", type: "button", onclick: () => { localStorage.removeItem(KEY_SLOT); location.hash = ""; location.reload(); } }, t().lock)),
  );
}

// ---------- the question card (used in stories and in review) ----------

function questionCard({ q, hook, onMark, showTag = true }) {
  const lang = state.lang;
  const it = lang === "it" ? content.italianQuestions[String(q.id)] : null;
  const body = h("div");
  const card = h("section", { class: "card checkpoint", "aria-label": `Question ${q.id}` }, body);

  function renderAsk() {
    const prior = state.marks[q.id]?.last;
    fill(body,
      showTag ? h("div", { class: "tag" }, `${t().sayIt} · Q${q.id}`) : null,
      h("p", { class: "question" }, q.question),
      it ? h("p", { class: "gloss", lang: "it" }, it.question) : null,
      prior ? h("p", {}, h("span", { class: `badge ${prior}` }, t()[prior])) : null,
      h("button", { class: "primary", type: "button", onclick: renderAnswer }, t().reveal),
    );
  }

  function renderAnswer() {
    const others = q.answers.filter((a) => !q.primary.includes(a));
    fill(body, 
      showTag ? h("div", { class: "tag" }, `${t().sayIt} · Q${q.id}`) : null,
      h("p", { class: "question" }, q.question),
      it ? h("p", { class: "gloss", lang: "it" }, it.question) : null,
      h("div", { class: "say" }, q.primary.map((a) => h("div", {}, a)), it ? h("span", { class: "it", lang: "it" }, it.answer) : null),
      lang === "it" ? h("p", { class: "muted" }, t().englishNote) : null,
      hook ? h("p", { class: "hook" }, "💡 ", hook) : null,
      others.length ? h("details", {}, h("summary", {}, t().others), h("ul", {}, others.map((a) => h("li", {}, a)))) : null,
      q.note ? h("p", { class: "muted" }, q.note) : null,
      h("div", { class: "marks" },
        ["knew", "almost", "missed"].map((r) => h("button", { type: "button", class: r, onclick: () => {
          state.marks[q.id] = nextState(state.marks[q.id], r, Date.now());
          saveState();
          onMark?.(r);
          renderAsk();
        } }, t()[r]))),
    );
  }
  renderAsk();
  return card;
}

// ---------- story ----------

function showStory(n) {
  const story = content.stories[n];
  const lang = story[state.lang] ? state.lang : "en";
  const data = story[lang];
  const enBlocks = new Map(story.en.blocks.map((b) => [`${b.type}:${b.id}`, b]));
  const body = h("div");
  const qids = data.blocks.filter((b) => b.type === "q").map((b) => b.id);
  const progress = h("p", { class: "muted" });
  const updateProgress = () => {
    progress.textContent = t().learned(qids.filter((id) => isLearned(state.marks[id])).length, qids.length);
  };

  const paraEls = [];
  for (const b of data.blocks) {
    const key = `${b.type}:${b.id}`;
    if (b.type === "p") {
      const p = h("p", { class: "story-p", "data-key": key, lang }, b.text);
      paraEls.push(p);
      body.append(p);
      if (lang === "it") {
        const en = story.en.blocks.find((x) => x.type === "p" && x.id === b.id);
        let note = null;
        const toggle = h("button", { type: "button", class: "small", "aria-expanded": "false", onclick: () => {
          if (note) { note.remove(); note = null; toggle.textContent = t().showEn; toggle.setAttribute("aria-expanded", "false"); return; }
          note = h("div", { class: "en-note", lang: "en" }, en.text);
          p.after(note);
          toggle.textContent = t().hideEn;
          toggle.setAttribute("aria-expanded", "true");
        } }, t().showEn);
        p.append(" ", toggle);
      }
    } else {
      const q = questionOf(b.id);
      const card = questionCard({ q, hook: b.hook, onMark: updateProgress });
      card.dataset.key = key;
      body.append(card);
    }
  }
  updateProgress();

  const speechOk = "speechSynthesis" in window;
  let speaking = false;
  const listen = speechOk ? h("button", { type: "button", class: "small", onclick: () => (speaking ? stopSpeaking() : speak()) }, "🔊 " + t().listen) : null;
  function speak() {
    const queue = paraEls.map((el) => ({ el, text: el.firstChild.textContent }));
    speaking = true;
    listen.textContent = "⏹ " + t().stop;
    const next = () => {
      const item = queue.shift();
      if (!speaking || !item) return stopSpeaking();
      document.querySelectorAll(".speaking").forEach((e) => e.classList.remove("speaking"));
      item.el.classList.add("speaking");
      item.el.scrollIntoView({ block: "center", behavior: "smooth" });
      const u = new SpeechSynthesisUtterance(item.text);
      u.lang = lang === "it" ? "it-IT" : "en-US";
      u.onend = next;
      u.onerror = () => stopSpeaking();
      speechSynthesis.speak(u);
    };
    next();
  }
  stopSpeaking = () => {
    speaking = false;
    if (speechOk) speechSynthesis.cancel();
    document.querySelectorAll(".speaking").forEach((e) => e.classList.remove("speaking"));
    if (listen) listen.textContent = "🔊 " + t().listen;
  };

  fill(app, 
    h("div", { class: "sticky-nav" }, h("div", { class: "topbar" },
      h("a", { href: "#/", class: "btn small" }, "← " + t().back),
      listen,
      langToggle(() => { rememberPlace(n); showStory(n); restorePlace(n); }))),
    h("h1", { lang }, data.title),
    progress,
    body,
    h("p", { class: "muted" }, t().footer),
  );

  // Keep your place: remember the first block on screen, and return to it.
  let ticking = false;
  const onScroll = () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => { ticking = false; if (document.body.contains(body)) rememberPlace(n); });
  };
  window.addEventListener("scroll", onScroll, { passive: true });
  const cleanup = () => window.removeEventListener("scroll", onScroll);
  window.addEventListener("hashchange", cleanup, { once: true });
  restorePlace(n);
}

function currentKey() {
  const els = [...app.querySelectorAll("[data-key]")];
  const top = els.find((el) => el.getBoundingClientRect().bottom > 90);
  return top?.dataset.key;
}
function rememberPlace(n) {
  const key = currentKey();
  if (key) { state.place[n] = key; saveState(); }
}
function restorePlace(n) {
  const key = state.place[n];
  if (!key) return window.scrollTo(0, 0);
  const el = app.querySelector(`[data-key="${key}"]`);
  if (el) window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 80);
}

// ---------- review ----------

function showReview() {
  const queue = dueIds();
  const total = queue.length;
  const slot = h("div");
  const head = h("p", { class: "muted" });
  function next() {
    const id = queue.shift();
    head.textContent = id == null ? "" : t().left(queue.length + 1);
    if (id == null) {
      fill(slot, h("div", { class: "card" }, h("p", {}, total ? t().done : t().nothingDue), h("a", { class: "btn primary", href: "#/" }, t().back)));
      return;
    }
    const q = questionOf(id);
    const story = content.stories[storyIdsOfQuestion(id)];
    const hook = (story[state.lang] ?? story.en).blocks.find((b) => b.type === "q" && b.id === id)?.hook;
    const card = questionCard({ q, hook, onMark: (r) => {
      // A missed question comes back in this same session, a few cards later.
      if (r === "missed") queue.splice(Math.min(3, queue.length), 0, id);
      setTimeout(next, 250);
    } });
    fill(slot, card);
  }
  fill(app, 
    h("div", { class: "topbar" }, h("a", { href: "#/", class: "btn small" }, "← " + t().back), langToggle(showReview)),
    h("h1", {}, t().review),
    head,
    slot,
  );
  next();
}

start();
