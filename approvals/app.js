// The ID of the intake app's table, starting with tbl. It's in the table's
// address on the Tables page. It has to be written here: that links this app.
const tableId = "tblZn5Rsamw";

const $ = (id) => document.getElementById(id);
const list = $("list");
const filterButtons = document.querySelectorAll("[data-filter]");

let requests;
let items = [];
let loaded = false;
let filter = "Pending";

// What an approver is doing with a request, by row ID, so a change from
// another user doesn't lose it: { declining, note, saving, error }.
const drafts = new Map();
// Each request's card, by row ID, redrawn only when it changes.
const cards = new Map();

const money = (amount) =>
  (amount ?? 0).toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: Number.isInteger(amount ?? 0) ? 0 : 2,
  });

// A date alone is that day everywhere; one with a time is the day it was here.
function dayText(value) {
  if (!value) return "";

  return new Date(value).toLocaleDateString(undefined, {
    dateStyle: "medium",
    timeZone: value.length === 10 ? "UTC" : undefined,
  });
}

function isPast(value) {
  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());

  return !!value && Date.parse(value.slice(0, 10)) < today;
}

const statusOf = (item) =>
  ["Approved", "Declined"].includes(item.status) ? item.status : "Pending";

const draftOf = (item) => drafts.get(item.sbd_row_id) ?? {};

function make(tag, className, text) {
  const element = document.createElement(tag);

  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function button(text, onclick, className = "button") {
  const element = make("button", className, text);

  element.type = "button";
  element.addEventListener("click", onclick);
  return element;
}

// Keeps a draft and redraws its card.
function setDraft(item, draft) {
  drafts.set(item.sbd_row_id, { ...draftOf(item), ...draft });
  cards.delete(item.sbd_row_id);
  render();
}

function materials(link) {
  let url;

  try {
    url = new URL(link);
  } catch {
    return null;
  }
  // Anyone could have typed it, so nothing that runs code.
  if (!["http:", "https:"].includes(url.protocol)) return null;

  const element = make("a", "materials", "Open materials");

  element.href = url.href;
  element.target = "_blank";
  element.rel = "noopener noreferrer";
  return element;
}

function footer(item) {
  const foot = make("div", "request-foot");
  const actions = make("div", "actions");
  const draft = draftOf(item);
  const status = statusOf(item);

  if (draft.error) {
    const line = make("p", "error-line", draft.error);

    line.setAttribute("role", "alert");
    foot.append(line);
  }

  if (status !== "Pending") {
    const decision = make("div", "decision");
    const text = make("div");
    const line = make("p");

    line.append(make("strong", status.toLowerCase(), status));
    if (item.decided) line.append(` ${dayText(item.decided)}`);
    text.append(line);
    if (item.note) text.append(make("p", "decision-note", item.note));
    decision.append(
      text,
      button("Reopen", () =>
        decide(item, { status: null, note: null, decided: null }),
      ),
    );
    foot.append(decision);
  } else if (draft.declining) {
    const label = make("label", "", "Reason");
    const note = make("textarea", "input");

    note.id = `note-${item.sbd_row_id}`;
    note.maxLength = 1000;
    note.value = draft.note ?? "";
    label.htmlFor = note.id;

    const confirm = button(
      "Decline request",
      () => decide(item, decision("Declined", note.value.trim())),
      "button primary",
    );

    confirm.disabled = !note.value.trim();
    note.addEventListener("input", () => {
      // Kept without a redraw, which would lose the cursor.
      drafts.set(item.sbd_row_id, { ...draftOf(item), note: note.value });
      confirm.disabled = !note.value.trim();
    });
    actions.append(
      button("Cancel", () => {
        setDraft(item, { declining: false, error: "" });
        focusIn(item, ".actions button");
      }),
      confirm,
    );
    foot.append(label, note, actions);
  } else {
    actions.append(
      button("Decline", () => {
        setDraft(item, { declining: true, error: "" });
        focusIn(item, "textarea");
      }),
      button(
        "Approve",
        () => decide(item, decision("Approved", null)),
        "button primary",
      ),
    );
    foot.append(actions);
  }

  if (draft.saving) {
    for (const control of foot.querySelectorAll("button, textarea")) {
      control.disabled = true;
    }
  }
  return foot;
}

const focusIn = (item, selector) =>
  cards.get(item.sbd_row_id)?.element.querySelector(selector)?.focus();

function draw(item) {
  const card = make("li", "card request");
  const head = make("div", "request-head");
  const title = make("div");
  const facts = make("dl", "facts");
  const late = statusOf(item) === "Pending" && isPast(item.launch);
  const dates = [item.launch, item.end].filter(Boolean).map(dayText);

  title.append(
    make("h2", "", item.campaign || "Untitled"),
    make(
      "p",
      "request-by",
      `${item.requester || "Unknown"} · ${dayText(item.sbd_created_at)}`,
    ),
  );
  head.append(
    title,
    make(
      "p",
      "request-budget",
      item.budget == null ? "No budget" : money(item.budget),
    ),
  );

  for (const [name, value, className] of [
    ["Goal", item.goal],
    ["Dates", dates.join(" – "), late ? "late" : ""],
    ["Audience", item.audience],
    ["Channels", [item.channels ?? []].flat().join(", ")],
  ]) {
    const fact = make("div");

    fact.append(make("dt", "", name), make("dd", className, value || "None"));
    facts.append(fact);
  }

  card.append(head, facts, make("p", "brief", item.brief ?? ""));

  const link = item.link && materials(item.link);

  if (link) card.append(link);
  card.append(footer(item));
  return card;
}

function cardOf(item) {
  const kept = cards.get(item.sbd_row_id);

  if (kept?.etag === item.sbd_etag) return kept.element;

  const element = draw(item);

  cards.set(item.sbd_row_id, { etag: item.sbd_etag, element });
  return element;
}

function shown() {
  const matching = items.filter((item) => statusOf(item) === filter);

  // Pending by launch, soonest first; decided by the latest decision.
  return filter === "Pending"
    ? matching.sort((a, b) =>
        (a.launch ?? "9999").localeCompare(b.launch ?? "9999"),
      )
    : matching.sort((a, b) => (b.decided ?? "").localeCompare(a.decided ?? ""));
}

function render() {
  const visible = shown();
  const focused = document.activeElement;
  const focusedId = focused?.id;
  const selection = [focused?.selectionStart, focused?.selectionEnd];

  list.replaceChildren(...visible.map(cardOf));

  // Moving a card drops focus from the note being typed in it.
  const again = list.contains(focused)
    ? focused
    : focusedId?.startsWith("note-") && $(focusedId);

  if (again && again !== document.activeElement) {
    again.focus({ preventScroll: true });
    if (again.tagName === "TEXTAREA") again.setSelectionRange(...selection);
  }

  const pending = items.filter((item) => statusOf(item) === "Pending");
  const total = pending.reduce((sum, item) => sum + (item.budget ?? 0), 0);

  $("summary").textContent = loaded
    ? `${pending.length} pending · ${money(total)}`
    : "Loading…";
  $("empty").textContent =
    filter === "Pending"
      ? "No pending requests."
      : `No ${filter.toLowerCase()} requests.`;
  $("empty").hidden = !loaded || visible.length > 0;

  for (const each of filterButtons) {
    const name = each.dataset.filter;
    const count = items.filter((item) => statusOf(item) === name).length;

    each.textContent = loaded ? `${name} ${count}` : name;
    each.setAttribute("aria-pressed", String(name === filter));
  }
}

function upsert(row) {
  const at = items.findIndex((each) => each.sbd_row_id === row.sbd_row_id);

  if (at < 0) items.push(row);
  // The event for an older change can arrive after a newer answer.
  else if (row.sbd_updated_at >= items[at].sbd_updated_at) items[at] = row;
}

const decision = (status, note) => ({
  status,
  note,
  decided: new Date().toISOString(),
});

async function decide(item, values) {
  const id = item.sbd_row_id;

  setDraft(item, { saving: true, error: "" });
  try {
    // With the etag, a request that changed since it was shown isn't decided.
    const row = await requests.update(id, {
      ...values,
      sbd_etag: item.sbd_etag,
    });

    drafts.delete(id);
    cards.delete(id);
    upsert(row);
    render();
  } catch (error) {
    // Show it as it is now, next to why it wasn't saved.
    try {
      upsert(await requests.get(id));
    } catch {
      // What's shown stays.
    }
    setDraft(item, { saving: false, error: error.message });
  }
}

function showNotice(message) {
  $("notice").textContent = message;
  $("notice").hidden = !message;
}

async function load() {
  try {
    const rows = [];

    // A read returns at most 1,000.
    for (let page = 1; ; page += 1) {
      const found = await requests.rows({
        sort: "sbd_created_at",
        limit: 1000,
        page,
      });

      rows.push(...found);
      if (found.length < 1000) break;
    }
    items = rows;
    loaded = true;
    showNotice("");
    render();
    return true;
  } catch (error) {
    if (!loaded) $("summary").textContent = "";
    showNotice(error.message);
    return false;
  }
}

function applyChange(change) {
  if (change.type === "reset") {
    load();
    return;
  }
  if (change.type === "delete") {
    items = items.filter((each) => each.sbd_row_id !== change.id);
    drafts.delete(change.id);
    cards.delete(change.id);
  } else {
    upsert(change.row);
  }
  render();
}

for (const each of filterButtons) {
  each.addEventListener("click", () => {
    filter = each.dataset.filter;
    render();
  });
}

async function start() {
  requests = window.stackboard.table(tableId);
  if (await load()) requests.subscribe(applyChange);
}

render();

if (!window.stackboard) {
  $("summary").textContent = "";
  showNotice("Open this app in Stackboard to see requests.");
} else if (!tableId) {
  $("summary").textContent = "";
  showNotice("Add the table's ID to approvals/app.js.");
} else {
  start();
}
