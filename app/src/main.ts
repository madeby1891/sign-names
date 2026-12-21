// SPDX-License-Identifier: Apache-2.0
// Sign Names: an open standard, by Anthony Mowl. https://avatarwhosigns.com/build/sign-names/
//
// My Sign Names: a web profile for the Sign Names standard. Plain DOM, no
// framework, no inline scripts or handlers. Every piece of profile text is put
// on the page as text, never as HTML (§13.1).

import {
  CONTEXTS,
  FILE_NAME,
  FORMS,
  ORIGINS,
  SHARES,
  choose,
  exportFor,
  generateKeys,
  profileText,
  readProfile,
  readTracks,
  sharesIn,
  signBytes,
  utf8Encode,
  type Choice,
  type ChooseRequest,
  type Context,
  type Held,
  type Kind,
  type Profile,
  type Share,
  type SignRecord,
  type Sources,
  type Track,
  type ViewerGroup,
} from "../../packages/core/src/index.js";
import { Camera, type CameraConfig } from "./camera.js";
import { ruleLink, verdict } from "./explain.js";
import {
  GROUPS,
  blankRecord,
  bringIn,
  check,
  circlesIn,
  groupOf,
  newProfile,
  openFile,
  parseRegions,
  putRecord,
  recordProblems,
  removeRecord,
  shareChoices,
  stamp,
  tidy,
  type GroupId,
} from "./model.js";
import * as store from "./store.js";
import { agreeShowings, trackFromFrames, tryShowing } from "./training.js";
import { CONTEXT_WORDS, FORM_WORDS, KIND_WORDS, ORIGIN_WORDS, SHARE_WORDS, SIGN_LANGUAGES, languageName, spaced } from "./words.js";

// ---------------------------------------------------------------- state

type Signing = { publicKey: string; pair: CryptoKeyPair };
type Extra = { role: "person" | "list" | "register"; held: Held; label: string };

const state: {
  profile: Profile | null;
  example: boolean;
  persistent: boolean;
  signing: Signing | null;
  extra: Extra[];
} = { profile: null, example: false, persistent: true, signing: null, extra: [] };

// ---------------------------------------------------------------- DOM helpers

type Child = Node | string | null | undefined | false;
type Props = {
  class?: string;
  text?: string;
  attrs?: Record<string, string>;
  on?: Partial<Record<keyof HTMLElementEventMap, (e: Event) => void>>;
  [prop: string]: unknown;
};

function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  const { class: cls, text, attrs, on, ...rest } = props;
  if (cls) el.className = cls;
  if (text !== undefined) el.textContent = text;
  for (const [k, v] of Object.entries(attrs ?? {})) el.setAttribute(k, v);
  for (const [k, v] of Object.entries(on ?? {})) el.addEventListener(k, v as EventListener);
  for (const [k, v] of Object.entries(rest)) if (v !== undefined) (el as unknown as Record<string, unknown>)[k] = v;
  for (const c of children) if (c !== null && c !== undefined && c !== false) el.append(c);
  return el;
}
/** Children without the empty ones. */
const kids = (...c: Child[]): (Node | string)[] => c.filter((x): x is Node | string => x !== null && x !== undefined && x !== false);
const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
let uid = 0;
const nextId = (p: string) => `${p}-${++uid}`;

/** A labelled field: label, optional hint, then the control. */
function field(label: string, control: HTMLElement, hint?: string): HTMLElement {
  const id = control.id || (control.id = nextId("f"));
  const hintEl = hint ? h("p", { class: "hint", id: `${id}-hint`, text: hint }) : null;
  if (hintEl) control.setAttribute("aria-describedby", hintEl.id);
  return h("div", { class: "field" }, h("label", { htmlFor: id, text: label }), hintEl, control);
}
function checkbox(label: string, checked: boolean, hint?: string): { row: HTMLElement; input: HTMLInputElement } {
  const input = h("input", { type: "checkbox", checked, id: nextId("c") });
  const hintEl = hint ? h("span", { class: "hint", id: `${input.id}-hint`, text: hint }) : null;
  if (hintEl) input.setAttribute("aria-describedby", hintEl.id);
  return { row: h("div", { class: "check" }, input, h("label", { htmlFor: input.id }, label, hintEl ? " " : "", hintEl)), input };
}
function button(text: string, onClick: (e: Event) => void, cls = "", type: "button" | "submit" = "button"): HTMLButtonElement {
  return h("button", { type, class: cls, text, on: { click: onClick } });
}

/** A short status line for screen readers and sighted users alike. */
function say(text: string): void {
  const s = $("status");
  s.textContent = "";
  // A fresh write so the same words are announced again.
  requestAnimationFrame(() => (s.textContent = text));
}

function download(name: string, text: string, type = "application/json"): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = h("a", { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---------------------------------------------------------------- keeping

async function keep(p: Profile): Promise<void> {
  state.profile = p;
  if (!state.example) await store.set("profile", profileText(p));
  renderAll();
}

async function load(): Promise<void> {
  state.persistent = await store.persistent();
  const text = await store.get<string>("profile");
  if (text) {
    const r = readProfile(text);
    if (r.ok) state.profile = r.profile;
    else say("The profile kept in this browser could not be read. Open a saved file to go on.");
  }
  state.signing = (await store.get<Signing>("signing")) ?? null;
}

// ---------------------------------------------------------------- start

function renderStart(root: HTMLElement): void {
  const name = h("input", { type: "text", autocomplete: "nickname", maxLength: 200 });
  const lang = h("select", {}, ...SIGN_LANGUAGES.map(([c, n]) => h("option", { value: c, text: n })));
  const written = h("input", { type: "text", value: navigator.language || "en", maxLength: 35, spellcheck: false });
  const regions = h("input", { type: "text", placeholder: "US", maxLength: 200, spellcheck: false });
  const child = checkbox("This profile is for a child", false, "A parent or guardian keeps it until the child is grown.");
  const guardian = h("input", { type: "text", maxLength: 200 });
  const guardianField = field("The guardian's name", guardian);
  guardianField.hidden = true;
  child.input.addEventListener("change", () => (guardianField.hidden = !child.input.checked));
  const problems = h("div", { class: "problems", attrs: { role: "alert" } });

  const form = h(
    "form",
    {
      class: "card start",
      attrs: { "aria-labelledby": "start-title" },
      on: {
        submit: (e) => {
          e.preventDefault();
          const r = parseRegions(regions.value);
          problems.textContent = "";
          if (!r.ok) {
            problems.textContent = `"${r.bad}" is not a region code. Use codes like US or US-MD.`;
            regions.focus();
            return;
          }
          if (child.input.checked && !guardian.value.trim()) {
            problems.textContent = "Write the guardian's name.";
            guardian.focus();
            return;
          }
          state.example = false;
          void keep(
            newProfile({
              ownerName: name.value,
              language: lang.value,
              writtenLanguage: written.value,
              regions: r.regions,
              ...(child.input.checked ? { minor: { guardian: guardian.value } } : {}),
            }),
          ).then(() => {
            say("Your profile is started.");
            $("names-title")?.focus();
          });
        },
      },
    },
    h("h2", { id: "start-title", text: "Start your profile" }),
    h("p", { text: "It takes a minute. You can change anything later." }),
    problems,
    field("Your name", name, "The name you go by. You can leave it empty."),
    field("Your sign language", lang),
    field("Written language", written, "A code such as en, es-MX or ja."),
    field("Your regions", regions, "Where your signs come from, first choice first. Codes such as US or US-MD."),
    child.row,
    guardianField,
    h("div", { class: "actions" }, button("Start my profile", () => {}, "primary", "submit"), button("Look at an example first", () => void loadExample(), "secondary")),
  );
  root.append(form);
}

async function loadExample(): Promise<void> {
  const res = await fetch("dist/examples/example-contexts.json");
  const r = readProfile(new Uint8Array(await res.arrayBuffer()));
  if (!r.ok) return say("The example could not be read.");
  state.example = true;
  state.profile = r.profile;
  renderAll();
  say("Showing the example profile of Tobias Wren, a made-up person. Nothing is kept.");
  $("names-title")?.focus();
}

// ---------------------------------------------------------------- the names

function badge(text: string, cls = ""): HTMLElement {
  return h("span", { class: `badge ${cls}`.trim(), text });
}

function card(r: SignRecord, p: Profile): HTMLElement {
  const past = r.until !== undefined;
  const retired = r.status === "retired";
  const lang = r.language && r.language !== p.language ? languageName(r.language) : null;
  const tracks = readTracks(r);
  const sign =
    r.form === "spelled"
      ? `Spelled: ${spaced(r.spelling ?? r.name)}`
      : (r.description ?? "A sign with no words given.");
  return h(
    "li",
    { class: `record${retired ? " retired" : ""}` },
    h("div", { class: "record-head" }, h("h4", { text: r.name }), button("Edit", () => openEditor(groupOf(r), r), "small", "button")),
    h("p", { class: "sign", text: sign }),
    h(
      "p",
      { class: "badges" },
      badge(`For: ${SHARE_WORDS[r.share].label}`, `share-${r.share}`),
      r.preferred ? badge("First choice") : null,
      r.contexts ? badge(`Used in: ${r.contexts.map((c) => CONTEXT_WORDS[c]).join(", ")}`, "context") : null,
      r.circle ? badge(`Known by: ${r.circle}`, "circle") : null,
      r.selfUse === false ? badge("Others call me this") : null,
      lang ? badge(lang) : null,
      retired ? badge("Retired", "warn") : null,
      past ? badge(`Until ${r.until}`, "warn") : null,
      tracks ? badge(`Shown to the camera ${tracks.length}x`) : null,
    ),
  );
}

function renderNames(root: HTMLElement): void {
  const p = state.profile!;
  const sec = h(
    "section",
    { id: "names", attrs: { "aria-labelledby": "names-title" } },
    h("h2", { id: "names-title", tabIndex: -1, text: p.owner.name ? `${p.owner.name}: sign names` : "Your sign names" }),
    h(
      "p",
      { class: "lede" },
      `${languageName(p.language)}. ${p.names.length} record${p.names.length === 1 ? "" : "s"}. `,
      state.example
        ? "This is an example. Nothing is kept."
        : state.persistent
          ? "Kept in this browser only. Nothing leaves this device unless you save a file."
          : "This browser cannot keep it between visits. Save a file before you close the page.",
    ),
    state.example ? h("p", {}, button("Start my own profile", () => startOver(), "primary")) : null,
  );
  for (const g of GROUPS) {
    const recs = p.names.filter((r) => groupOf(r) === g.id);
    sec.append(
      h(
        "section",
        { class: "group", attrs: { "aria-labelledby": `g-${g.id}` } },
        h("h3", { id: `g-${g.id}`, text: g.title }),
        h("p", { class: "hint", text: g.about }),
        recs.length ? h("ul", { class: "records" }, ...recs.map((r) => card(r, p))) : h("p", { class: "empty", text: "Nothing here yet." }),
        button(g.add, () => openEditor(g.id), "secondary"),
      ),
    );
  }
  root.append(sec);
}

function startOver(): void {
  state.example = false;
  state.profile = null;
  renderAll();
  document.querySelector<HTMLElement>(".start input")?.focus();
}

// ---------------------------------------------------------------- the editor

let camera: Camera | null = null;

function openEditor(group: GroupId, existing?: SignRecord): void {
  const p = state.profile!;
  const dialog = $<HTMLDialogElement>("editor");
  const draft: SignRecord = existing ? structuredClone(existing) : blankRecord(group);
  const isPerson = group === "people";
  const g = GROUPS.find((x) => x.id === group)!;
  dialog.replaceChildren();

  const problems = h("div", { class: "problems", tabIndex: -1, attrs: { role: "alert" } });
  const name = h("input", { type: "text", value: draft.name, required: true, maxLength: 200 });
  const kindSel =
    group === "things"
      ? h(
          "select",
          {},
          ...(["organization", "product", "word", "other"] as const).map((k) => h("option", { value: k, text: KIND_WORDS[k], selected: draft.kind === k })),
        )
      : null;

  // How it is signed.
  const formSet = h("fieldset", { class: "choices" }, h("legend", { text: "How is it signed?" }));
  const formInputs = new Map<string, HTMLInputElement>();
  const formName = nextId("form");
  for (const f of FORMS) {
    const input = h("input", { type: "radio", name: formName, value: f, checked: draft.form === f, id: nextId("r") });
    formInputs.set(f, input);
    formSet.append(
      h("div", { class: "check" }, input, h("label", { htmlFor: input.id }, FORM_WORDS[f].label, FORM_WORDS[f].about ? h("span", { class: "hint", text: ` ${FORM_WORDS[f].about}` }) : null)),
    );
  }
  formSet.append(h("p", { class: "hint", text: "No sign yet? Choose Spelled. This app never makes up a sign." }));
  const letters = h("input", { type: "text", value: draft.letters ?? "", maxLength: 8, spellcheck: false, autocapitalize: "characters" });
  const lettersField = field("Letters", letters, "The letter or letters the sign is built on.");
  const description = h("textarea", { value: draft.description ?? "", rows: 3, maxLength: 2000 });
  const descField = field("The sign, in your own words", description, "Handshape, where it is made, how it moves. Only people you share it with see this.");

  // Who gets it.
  const shareSet = h("fieldset", { class: "choices" }, h("legend", { text: "Who gets it?" }));
  const shareName = nextId("share");
  const shareInputs = new Map<Share, { input: HTMLInputElement; why: HTMLElement }>();
  for (const s of SHARES) {
    const input = h("input", { type: "radio", name: shareName, value: s, checked: draft.share === s, id: nextId("r") });
    const why = h("span", { class: "hint why" });
    shareInputs.set(s, { input, why });
    shareSet.append(h("div", { class: "check" }, input, h("label", { htmlFor: input.id }, SHARE_WORDS[s].label, h("span", { class: "hint", text: ` ${SHARE_WORDS[s].about}` }), " ", why)));
  }
  const consent = checkbox("They agreed to me sharing this", !!draft.subjectConsent);
  const figure = checkbox("They are a public figure", !!draft.publicFigure, "Someone in public office or known for their own public work.");

  // More.
  const aliases = h("input", { type: "text", value: (draft.aliases ?? []).join(", "), maxLength: 2000 });
  const spelling = h("input", { type: "text", value: draft.spelling ?? "", maxLength: 100, spellcheck: false });
  const ctxBoxes = new Map<Context, HTMLInputElement>();
  const dfBoxes = new Map<Context, HTMLInputElement>();
  const ctxSet = h("fieldset", { class: "choices inline" }, h("legend", { text: "Where is it used?" }), h("p", { class: "hint", text: "Leave all empty for anywhere its sharing allows." }));
  const dfSet = h("fieldset", { class: "choices inline" }, h("legend", { text: "First choice in" }));
  for (const c of CONTEXTS) {
    const a = checkbox(CONTEXT_WORDS[c], !!draft.contexts?.includes(c));
    ctxBoxes.set(c, a.input);
    ctxSet.append(a.row);
    const b = checkbox(CONTEXT_WORDS[c], !!draft.defaultFor?.includes(c));
    dfBoxes.set(c, b.input);
    dfSet.append(b.row);
  }
  const preferred = checkbox("Use this one when more than one fits", !!draft.preferred);
  const circle = h("input", { type: "text", value: draft.circle ?? "", maxLength: 200 });
  const circleOnly = checkbox("Only this circle uses it", !!draft.circleOnly, "It is never shown or signed anywhere else.");
  const selfUse = checkbox("I introduce myself with this name", draft.selfUse !== false, "Untick for a name others call you but you never use for yourself.");
  const origin = h("select", {}, h("option", { value: "", text: "Not said" }), ...ORIGINS.map((o) => h("option", { value: o, text: ORIGIN_WORDS[o], selected: draft.origin === o })));
  const text = (v: string | undefined, max = 200) => h("input", { type: "text", value: v ?? "", maxLength: max });
  const givenBy = text(draft.givenBy);
  const givenOn = text(draft.givenOn, 10);
  const givenAt = text(draft.givenAt);
  const from = text(draft.from, 10);
  const until = text(draft.until, 10);
  const region = text(draft.region, 6);
  const where = text(draft.where);
  const language = h(
    "select",
    {},
    h("option", { value: "", text: `The profile's: ${languageName(p.language)}` }),
    ...SIGN_LANGUAGES.filter(([c]) => c !== p.language).map(([c, n]) => h("option", { value: c, text: n, selected: draft.language === c })),
  );

  const readDraft = (): SignRecord => {
    const list = (m: Map<Context, HTMLInputElement>) => CONTEXTS.filter((c) => m.get(c)!.checked);
    const r: SignRecord = {
      ...draft,
      name: name.value.trim(),
      kind: (kindSel?.value as Kind | undefined) ?? draft.kind,
      form: ([...formInputs].find(([, i]) => i.checked)?.[0] ?? "spelled") as SignRecord["form"],
      letters: letters.value.trim().toUpperCase(),
      description: description.value.trim(),
      share: ([...shareInputs].find(([, x]) => x.input.checked)?.[0] ?? "private") as Share,
      aliases: aliases.value.split(",").map((s) => s.trim()).filter(Boolean),
      spelling: spelling.value.trim(),
      contexts: list(ctxBoxes),
      defaultFor: list(dfBoxes),
      preferred: preferred.input.checked,
      circle: circle.value.trim(),
      circleOnly: circleOnly.input.checked,
      origin: (origin.value || undefined) as SignRecord["origin"],
      givenBy: givenBy.value.trim(),
      givenOn: givenOn.value.trim(),
      givenAt: givenAt.value.trim(),
      from: from.value.trim(),
      until: until.value.trim(),
      region: region.value.trim().toUpperCase(),
      where: where.value.trim(),
      language: language.value || undefined,
    } as SignRecord;
    if (draft.self) r.selfUse = selfUse.input.checked;
    if (isPerson) {
      r.subjectConsent = consent.input.checked;
      r.publicFigure = figure.input.checked;
    }
    for (const k of Object.keys(r) as (keyof SignRecord)[]) if (r[k] === undefined) delete r[k];
    return r;
  };

  /** Keep the form's choices in line with the rules as the owner changes things. */
  const sync = () => {
    const r = readDraft();
    const form = r.form;
    lettersField.hidden = form !== "initialized" && form !== "lexicalized";
    lettersField.querySelector(".hint")!.textContent = form === "lexicalized" ? "The letters of the spelling." : "The letter or letters the sign is built on.";
    descField.querySelector("label")!.textContent = form === "spelled" ? "Notes, in your own words (optional)" : "The sign, in your own words";
    for (const c of shareChoices(tidy(r), p)) {
      const x = shareInputs.get(c.share)!;
      x.input.disabled = !c.allowed;
      x.why.textContent = c.allowed ? "" : c.why ?? "";
      if (!c.allowed && x.input.checked) {
        x.input.checked = false;
        shareInputs.get("private")!.input.checked = true;
      }
    }
  };
  dialog.addEventListener("change", sync);
  dialog.addEventListener("input", (e) => {
    if (e.target === name) sync();
  });

  const save = (e: Event) => {
    e.preventDefault();
    const r = tidy(readDraft());
    const issues = recordProblems(r, p);
    const next = issues.length ? null : putRecord(p, r, existing?.id);
    const schema = next ? check(next) : [];
    if (issues.length || schema.length) {
      problems.replaceChildren(
        h("p", { text: "This cannot be kept yet:" }),
        h("ul", {}, ...[...issues, ...schema.map((s) => s.message)].map((m) => h("li", { text: m }))),
      );
      problems.focus();
      return;
    }
    closeEditor();
    void keep(next!).then(() => say(`${r.name} is kept.`));
  };

  const remove = () => {
    if (!existing) return;
    if (!confirm(`Delete ${existing.name} for good? This cannot be undone. To put a sign name away and keep it as your history, retire it instead.`)) return;
    closeEditor();
    void keep(removeRecord(p, existing.id)).then(() => say(`${existing.name} is deleted.`));
  };
  const retireIt = () => {
    if (!existing) return;
    if (!confirm(`Retire ${existing.name}? No app will sign it again. It stays in your own file as your history, and only you see it.`)) return;
    closeEditor();
    const r = tidy({ ...existing, status: "retired", retiredOn: new Date().toISOString().slice(0, 10) });
    void keep(putRecord(p, r)).then(() => say(`${existing.name} is retired.`));
  };

  const more = h(
    "details",
    { class: "more", open: !!existing && hasMore(existing) },
    h("summary", { text: "More" }),
    field("Other written forms", aliases, "A short name, a married name, a name in another script. Separate them with commas."),
    field("Letters to spell", spelling, "Only when they are not the written name as it stands: MACYS for Macy's."),
    ctxSet,
    dfSet,
    preferred.row,
    field("Who knows this sign", circle, 'In your words: "My family", "Friends in Manchester".'),
    circleOnly.row,
    draft.self ? selfUse.row : null,
    field("Where it came from", origin),
    field("Given by", givenBy, "Only if you want it written down."),
    field("Given on", givenOn, "A year, a year and month, or a date: 1994, 1994-06, 1994-06-01."),
    field("Given at", givenAt),
    field("In use from", from, "A year, a year and month, or a date."),
    field("In use until", until, "Fill this in when you stop using it. It becomes your history."),
    field("Region", region, "A code such as US or US-MD."),
    field("Where, in your words", where, '"East side of Riverbend".'),
    field("Sign language of this sign", language),
  );

  const showSection = h("section", { class: "show", attrs: { "aria-labelledby": "show-title" } });
  renderShow(showSection, draft);

  dialog.append(
    h(
      "form",
      { attrs: { "aria-labelledby": "editor-title", novalidate: "" }, on: { submit: save } },
      h("div", { class: "dialog-head" }, h("h2", { id: "editor-title", text: existing ? `Edit: ${existing.name}` : g.add }), button("Close", () => closeEditor(), "small")),
      problems,
      field(isPerson ? "Their name" : group === "self" ? "The written name" : "The name", name, isPerson ? "The name they go by. Never a legal name unless they want it." : undefined),
      kindSel ? field("What it is", kindSel) : null,
      formSet,
      lettersField,
      descField,
      isPerson
        ? h(
            "div",
            { class: "note" },
            h("p", { text: "This is your own note of how you sign their name. It stays private, or goes to family or people you pick, unless they agreed or are a public figure." }),
            consent.row,
            figure.row,
          )
        : null,
      shareSet,
      more,
      showSection,
      h(
        "div",
        { class: "actions" },
        button("Keep it", () => {}, "primary", "submit"),
        button("Cancel", () => closeEditor(), "secondary"),
        existing && existing.status !== "retired" ? button("Retire", retireIt, "secondary") : null,
        existing ? button("Delete", remove, "danger") : null,
      ),
    ),
  );
  sync();
  dialog.showModal();
  name.focus();
}

const hasMore = (r: SignRecord) =>
  ["aliases", "spelling", "contexts", "defaultFor", "preferred", "circle", "circleOnly", "selfUse", "origin", "givenBy", "givenOn", "givenAt", "from", "until", "region", "where", "language"].some((k) => k in r);

function closeEditor(): void {
  camera?.stop();
  camera = null;
  const d = $<HTMLDialogElement>("editor");
  if (d.open) d.close();
}

// ---------------------------------------------------------------- show your sign

let cameraConfig: CameraConfig | null = null;

function renderShow(root: HTMLElement, draft: SignRecord): void {
  const kept = readTracks(draft);
  const takes: Track[] = [];
  const msg = h("p", { class: "camera-msg", attrs: { role: "status", "aria-live": "polite" } });
  const video = h("video", { muted: true, playsInline: true, autoplay: false, attrs: { "aria-label": "Your camera" } });
  const meter = h("div", { class: "meter", attrs: { "aria-hidden": "true" } }, h("div", { class: "fill" }));
  const stage = h("div", { class: "stage", hidden: true }, video, meter);
  const actions = h("div", { class: "actions" });
  const set = (text: string) => (msg.textContent = text);

  const record = async (label: string): Promise<ReturnType<typeof trackFromFrames> | null> => {
    if (!camera?.ready) return null;
    for (const n of [3, 2, 1]) {
      set(`${label}: get ready. ${n}`);
      await new Promise((r) => setTimeout(r, 700));
    }
    set(`${label}: sign it now.`);
    const fill = meter.firstElementChild as HTMLElement;
    const frames = await camera.record(2500, (done, hand) => {
      fill.style.width = `${Math.round(done * 100)}%`;
      meter.classList.toggle("seen", hand);
    });
    fill.style.width = "0";
    return trackFromFrames(frames);
  };

  const showButtons = () => {
    actions.replaceChildren(...kids(
      button(takes.length === 0 ? "Record showing 1" : takes.length === 1 ? "Record showing 2" : "Show it again from the start", async () => {
        if (takes.length >= 2) takes.length = 0;
        const t = await record(`Showing ${takes.length + 1}`);
        if (!t) return;
        if (!t.ok) return set("I could not see your hand for long enough. Try again, with your hand and shoulders in view.");
        takes.push(t.track);
        if (takes.length === 2) {
          if (!agreeShowings(takes[0]!, takes[1]!)) {
            takes.pop();
            set("The two showings were not alike. Record showing 2 again.");
          } else {
            (draft as Record<string, unknown>)["x-tracks"] = { v: 1, takes: takes.map((x) => x.map((f) => [...f])) };
            set("Got it. Both showings are kept on this record when you press Keep it. Now try it.");
          }
        } else set("Showing 1 is recorded. Now record showing 2.");
        showButtons();
      }),
      readTracks(draft) ? button("Try it", async () => {
        const t = await record("Try it");
        if (!t || !t.ok) return set("I could not see your hand for long enough. Try again.");
        const m = tryShowing(readTracks(draft)!, t.track);
        set(m.ok ? "That matches your sign." : "That does not match your sign. Try again, or record it again.");
      }) : null,
      button("Stop the camera", () => {
        camera?.stop();
        camera = null;
        stage.hidden = true;
        set("The camera is off.");
        renderIntro();
      }, "secondary"),
    ));
  };

  const renderIntro = () => {
    const c = cameraConfig;
    actions.replaceChildren(
      c
        ? button("Start the camera", async () => {
            camera = new Camera(video, c);
            stage.hidden = false;
            try {
              await camera.start(set);
              showButtons();
            } catch (e) {
              camera.stop();
              camera = null;
              stage.hidden = true;
              set(e instanceof Error ? e.message : "The camera did not start.");
            }
          })
        : h("p", { class: "hint", text: "The camera is not set up on this site." }),
    );
  };

  root.append(...kids(
    h("h3", { id: "show-title", text: "Show your sign (optional)" }),
    h("p", { text: "Show the sign to your camera twice. This app keeps the movement of your hand as numbers on this record, so it can know the sign when you make it again. Camera pictures never leave this device and are not kept." }),
    kept ? h("p", { class: "hint", text: `This record has ${kept.length} showings kept.` }) : null,
    cameraConfig
      ? h(
          "details",
          { class: "downloads" },
          h("summary", { text: "What the camera downloads, before it starts" }),
          h("p", { text: "Once, the first time. Your browser may keep a copy. Nothing is sent back." }),
          h("ul", {}, ...cameraConfig.downloads.map((d) => h("li", {}, `${d.what}, ${d.size}, from `, h("code", { text: d.from })))),
          h("p", { class: "hint", text: "The hand and body models are MediaPipe, by Google, under the Apache 2.0 licence." }),
        )
      : null,
    stage,
    msg,
    actions,
  ));
  renderIntro();
}

// ---------------------------------------------------------------- save and open

function renderFiles(root: HTMLElement): void {
  const p = state.profile!;
  const levels = sharesIn(p);
  const boxes = new Map<Share, HTMLInputElement>();
  const copySet = h("fieldset", { class: "choices inline" }, h("legend", { text: "Who is the copy for?" }));
  for (const s of SHARES) {
    const c = checkbox(SHARE_WORDS[s].label, s === "public");
    boxes.set(s, c.input);
    copySet.append(c.row);
  }
  const fileInput = h("input", { type: "file", accept: ".json,application/json", id: "open-file" });
  const openResult = h("div", { id: "open-result", attrs: { "aria-live": "polite" } });
  fileInput.addEventListener("change", () => void openPicked(fileInput, openResult));
  const keyOut = h("p", { class: "key", hidden: true });

  const sec = h(
    "section",
    { id: "files", attrs: { "aria-labelledby": "files-title" } },
    h("h2", { id: "files-title", text: "Save and open" }),
    h("p", { class: "lede", text: "Your file is yours. Save it to keep it, to move it to another device, or to give it to an app you choose." }),
    h(
      "div",
      { class: "cards" },
      h(
        "div",
        { class: "card" },
        h("h3", { text: "Save everything" }),
        h("p", { text: `All ${p.names.length} records, as ${FILE_NAME}. Keep this one to yourself: it holds your private records too.` }),
        button("Save my whole profile", () => void saveFile(p), "primary"),
      ),
      h(
        "div",
        { class: "card" },
        h("h3", { text: "Save a copy for someone" }),
        h("p", { text: "A copy with only the records at the levels you tick. Give an app only what it needs." }),
        copySet,
        button("Save the copy", () => {
          const chosen = SHARES.filter((s) => boxes.get(s)!.checked);
          if (!chosen.length) return say("Tick at least one.");
          const copy = exportFor(p, chosen);
          void saveFile(copy).then(() => say(`Saved a copy with ${copy.names.length} records.`));
        }, "secondary"),
        levels.length ? h("p", { class: "hint", text: `Your records are at: ${levels.map((l) => SHARE_WORDS[l].label).join(", ")}.` }) : null,
      ),
      h(
        "div",
        { class: "card" },
        h("h3", { text: "Open a file" }),
        h("p", { text: "Bring in records from a sign-names.json you saved. Nothing you have is replaced unless you say yes." }),
        field("Choose a file", fileInput),
        openResult,
      ),
      h(
        "div",
        { class: "card" },
        h("h3", { text: "Sign my files" }),
        h("p", { text: "A signature lets an app tell that a later copy came from the same hand. This app makes and keeps the key. You never handle it." }),
        state.signing
          ? h(
              "div",
              {},
              h("p", { text: "On. Every file you save gets a sign-names.json.sig beside it." }),
              button("Show my public key", () => {
                keyOut.hidden = !keyOut.hidden;
                keyOut.textContent = state.signing!.publicKey;
              }, "secondary"),
              keyOut,
            )
          : button("Turn on signing", () => void turnOnSigning(), "secondary"),
      ),
    ),
    state.example
      ? null
      : h("p", { class: "danger-zone" }, button("Delete everything in this browser", () => void deleteAll(), "danger")),
  );
  root.append(sec);
}

async function saveFile(p: Profile): Promise<void> {
  let out = stamp(p);
  if (state.signing) out = { ...out, owner: { ...out.owner, key: state.signing.publicKey } };
  const problems = check(out);
  if (problems.length) return say(`This file would not be valid: ${problems[0]!.message}`);
  const text = profileText(out);
  download(FILE_NAME, text);
  if (state.signing) {
    const sig = await signBytes(utf8Encode(text), state.signing.pair.privateKey);
    download(`${FILE_NAME}.sig`, sig + "\n", "text/plain");
  }
  if (p === state.profile && !state.example) await keep(out);
  say(state.signing ? "Saved, with its signature." : "Saved.");
}

async function turnOnSigning(): Promise<void> {
  // The private key is made inside the browser and can never be read out (§11.8: no keys by hand).
  const keys = await generateKeys(false);
  state.signing = { publicKey: keys.publicKey, pair: keys.pair };
  await store.set("signing", state.signing);
  renderAll();
  say("Signing is on.");
}

async function deleteAll(): Promise<void> {
  if (!confirm("Delete your profile and signing key from this browser? This cannot be undone. Save a file first if you want to keep them.")) return;
  await store.clearAll();
  state.profile = null;
  state.signing = null;
  renderAll();
  say("Everything is deleted from this browser.");
}

async function openPicked(input: HTMLInputElement, out: HTMLElement): Promise<void> {
  const f = input.files?.[0];
  out.replaceChildren();
  if (!f) return;
  const r = openFile(state.profile, new Uint8Array(await f.arrayBuffer()));
  if (!r.ok) {
    out.append(h("p", { class: "problems", text: `${f.name} could not be opened:` }), h("ul", {}, ...r.problems.slice(0, 8).map((x) => h("li", { text: x.message }))));
    return;
  }
  const { fresh, clashes, same } = r.incoming;
  const pick = new Map<string, HTMLInputElement>();
  const replace = new Map<string, HTMLInputElement>();
  out.append(...kids(
    h("p", { text: `${f.name}: ${r.file.names.length} records. ${fresh.length} new, ${clashes.length} different from yours, ${same} the same.` }),
    r.expired ? h("p", { class: "hint", text: "This file is past its end date. You can still open it and set a new one." }) : null,
  ));
  if (fresh.length)
    out.append(
      h("fieldset", { class: "choices" }, h("legend", { text: "New records" }), ...fresh.map((x) => {
        const c = checkbox(`${x.name} (${SHARE_WORDS[x.share].label})`, x.status !== "retired");
        pick.set(x.id, c.input);
        return c.row;
      })),
    );
  if (clashes.length)
    out.append(
      h("fieldset", { class: "choices" }, h("legend", { text: "Records you already have, changed in this file" }), ...clashes.map(({ incoming }) => {
        const c = checkbox(`Replace my ${incoming.name} with the one in this file`, false);
        replace.set(incoming.id, c.input);
        return c.row;
      })),
    );
  if (!fresh.length && !clashes.length) return;
  out.append(
    button("Bring them in", () => {
      const yes = new Set([...replace].filter(([, i]) => i.checked).map(([id]) => id));
      const chosen = [...fresh.filter((x) => pick.get(x.id)?.checked), ...clashes.map((c) => c.incoming).filter((x) => yes.has(x.id))];
      const base = state.profile ?? newProfile({ language: r.file.language, ...(r.file.owner.name ? { ownerName: r.file.owner.name } : {}), ...(r.file.regions ? { regions: r.file.regions } : {}) });
      const next = bringIn(base, chosen, yes);
      const problems = check(next);
      if (problems.length) return say(`These records cannot be brought in together: ${problems[0]!.message}`);
      state.example = false;
      void keep(next).then(() => say(`Brought in ${chosen.length} records.`));
    }, "primary"),
  );
}

// ---------------------------------------------------------------- how an app would sign this

function renderTry(root: HTMLElement): void {
  const p = state.profile!;
  const nameInput = h("input", { type: "text", id: "try-name", attrs: { list: "try-names" }, autocomplete: "off", maxLength: 200 });
  const names = h("datalist", { id: "try-names" }, ...[...new Set(p.names.flatMap((r) => [r.name, ...(r.aliases ?? [])]))].map((n) => h("option", { value: n })));
  const viewerName = nextId("viewer");
  const viewers: [string, string][] = [
    ["public", "Someone the app knows nothing about"],
    ["family", "Family"],
    ["community", "People I picked"],
    ["family,community", "Family who are also people I picked"],
  ];
  const viewerSet = h("fieldset", { class: "choices" }, h("legend", { text: "Who is watching?" }), ...viewers.map(([v, l], i) => {
    const input = h("input", { type: "radio", name: viewerName, value: v, checked: i === 0, id: nextId("r") });
    return h("div", { class: "check" }, input, h("label", { htmlFor: input.id, text: l }));
  }));
  const setting = h("select", { id: "try-setting" }, h("option", { value: "", text: "Not known" }), ...CONTEXTS.map((c) => h("option", { value: c, text: CONTEXT_WORDS[c] })));
  const circle = h("select", { id: "try-circle" }, h("option", { value: "", text: "None, or not known" }), ...circlesIn(p).map((c) => h("option", { value: c, text: c })));
  const intro = checkbox("I am introducing myself", false);
  const knows = checkbox("They have seen this sign name from me before", false);
  const ambiguous = checkbox("The name could mean more than one person here", false);
  const result = h("div", { class: "result", attrs: { "aria-live": "polite" } });
  const extraList = h("ul", { class: "extra" });
  const extraFile = h("input", { type: "file", accept: ".json,application/json", id: "try-file" });
  const extraRole = h("select", { id: "try-role" }, h("option", { value: "person", text: "The named person's own profile, given to me by them" }), h("option", { value: "list", text: "A regional list I picked" }), h("option", { value: "register", text: "An entry from a register I picked" }));

  const run = () => {
    const name = nameInput.value.trim();
    if (!name && !intro.input.checked) {
      result.replaceChildren(h("p", { class: "hint", text: "Type a name to see what an app would do." }));
      return;
    }
    const v = (document.querySelector<HTMLInputElement>(`input[name="${viewerName}"]:checked`)?.value ?? "public").split(",").filter((x) => x !== "public") as ViewerGroup[];
    const req: ChooseRequest = {
      ...(name ? { name } : {}),
      ...(v.length ? { viewer: v } : {}),
      ...(setting.value ? { setting: setting.value as Context } : {}),
      ...(circle.value ? { circle: circle.value } : {}),
      introduction: intro.input.checked,
      viewerKnowsSign: knows.input.checked,
      ambiguous: ambiguous.input.checked,
    };
    const sources: Sources = {
      user: { profile: p },
      ...(state.extra.find((e) => e.role === "person") ? { person: state.extra.find((e) => e.role === "person")!.held } : {}),
      lists: state.extra.filter((e) => e.role === "list").map((e) => e.held),
      registers: state.extra.filter((e) => e.role === "register").map((e) => e.held),
    };
    showResult(result, choose(req, sources), req);
  };
  const extraAdded = () => {
    extraList.replaceChildren(...state.extra.map((e, i) => h("li", {}, `${e.label} `, button("Remove", () => {
      state.extra.splice(i, 1);
      extraAdded();
      run();
    }, "small"))));
  };
  extraFile.addEventListener("change", async () => {
    const f = extraFile.files?.[0];
    if (!f) return;
    const r = readProfile(new Uint8Array(await f.arrayBuffer()));
    extraFile.value = "";
    if (!r.ok) return say(`${f.name} could not be read: ${r.problems[0]!.message}`);
    const role = extraRole.value as Extra["role"];
    const want = role === "person" ? "personal" : role === "list" ? "regional" : "entry";
    if (r.profile.profile !== want) return say(`${f.name} is a ${r.profile.profile} file, not what you picked.`);
    if (role === "person") state.extra = state.extra.filter((e) => e.role !== "person");
    state.extra.push({ role, held: { profile: r.profile, trust: "in-hand" }, label: `${f.name} (${extraRole.selectedOptions[0]!.text.toLowerCase()})` });
    extraAdded();
    run();
    say(`${f.name} is added to this test. It is not kept.`);
  });

  const form = h(
    "form",
    { class: "try-form", on: { input: run, change: run, submit: (e) => (e.preventDefault(), run()) } },
    field("A written name", nameInput, "A name in your profile, or any other."),
    names,
    viewerSet,
    field("Where", setting),
    field("The circle they are in", circle),
    intro.row,
    knows.row,
    ambiguous.row,
    h(
      "details",
      { class: "more" },
      h("summary", { text: "Add other profiles to this test" }),
      h("p", { class: "hint", text: "Files you add here are used only for this test and are not kept." }),
      field("This file is", extraRole),
      field("File", extraFile),
      extraList,
    ),
  );

  root.append(
    h(
      "section",
      { id: "try", attrs: { "aria-labelledby": "try-title" } },
      h("h2", { id: "try-title", text: "How an app would sign this" }),
      h("p", { class: "lede", text: "Type a name. This runs the standard's rules for choosing a sign, on this device, and shows which rule decided." }),
      h("div", { class: "try" }, form, result),
    ),
  );
  extraAdded();
  run();
}

function showResult(root: HTMLElement, c: Choice, req: ChooseRequest): void {
  const v = verdict(c);
  const steps = h("ol", { class: "trace" }, ...c.trace.map((s) => {
    const link = ruleLink(s.rule);
    return h("li", {}, link ? h("a", { href: link, class: "rule", text: s.rule, target: "_blank", rel: "noopener" }) : h("span", { class: "rule", text: s.rule }), " ", s.text);
  }));
  root.replaceChildren(
    h("p", { class: `verdict verdict-${c.action}` }, h("span", { class: "action", text: v.action }), " ", v.headline),
    ...v.details.map((d) => h("p", { class: "detail", text: d })),
    h("h3", { text: "Why" }),
    steps,
    h(
      "details",
      { class: "dev" },
      h("summary", { text: "For developers" }),
      h("p", { text: "The same call in @sign-names/core:" }),
      h("pre", {}, h("code", { text: `choose(${JSON.stringify(req, null, 2)}, { user: { profile } })` })),
      h("p", { text: "Result:" }),
      h("pre", {}, h("code", { text: JSON.stringify({ ...c, trace: undefined }, null, 2) })),
    ),
  );
}

// ---------------------------------------------------------------- render

function renderAll(): void {
  const root = $("app");
  root.replaceChildren();
  if (!state.profile) {
    root.append(
      h("h1", { text: "My Sign Names" }),
      h("p", { class: "lede", text: "Keep your sign names, and the signs you use for people, places and things, in one small file you control. Any signing app can read it, only with your yes." }),
    );
    renderStart(root);
  } else {
    root.append(h("h1", { class: "visually-hidden", text: "My Sign Names" }));
    renderNames(root);
    renderFiles(root);
    renderTry(root);
  }
  document.querySelectorAll<HTMLElement>("[data-needs-profile]").forEach((el) => (el.hidden = !state.profile));
}

async function main(): Promise<void> {
  const dialog = $<HTMLDialogElement>("editor");
  dialog.addEventListener("close", () => {
    camera?.stop();
    camera = null;
  });
  try {
    const mod = (await import(new URL("config.js", document.baseURI).href)) as { default?: { camera?: CameraConfig } };
    cameraConfig = mod.default?.camera ?? null;
  } catch {
    cameraConfig = null;
  }
  await load();
  if (location.hash === "#example" && !state.profile) await loadExample();
  else renderAll();
}

void main();
