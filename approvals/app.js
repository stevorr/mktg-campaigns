// The ID of the intake app's table, from this app's CAMPAIGN_TABLE variable in
// Stackboard. Stackboard fills it in when the app runs, and links the table.
const tableId = "%CAMPAIGN_TABLE%";

const filterButtons = document.querySelectorAll("[data-filter]");
const narrow = matchMedia("(max-width: 860px)");

let requests;
let items = [];
let loaded = false;
let filter = "Pending";
// The row ID of the request beside the list. It stays there after a decision,
// until the next one takes its place.
let selected = null;
// Whether it was opened on a narrow page, which shows it instead of the list.
let opened = false;
let advancing = 0;

// What an approver is doing with a request, by row ID, so a change from
// another user doesn't lose it: { declining, note, saving, error }.
const drafts = new Map();
// Each request's button in the list, by row ID, redrawn only when it changes.
const entries = new Map();
// What the detail was last drawn from.
let drawn = {};

const draftOf = (id) => drafts.get(id) ?? {};
const itemOf = (id) => items.find((each) => each.sbd_row_id === id);
const datesOf = (item) =>
  [item.launch, item.end].filter(Boolean).map(dayText).join(" – ");

// Whether a request is still waiting after its launch date.
function isLate(item) {
  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());

  return (
    statusOf(item) === "Pending" &&
    !!item.launch &&
    Date.parse(item.launch.slice(0, 10)) < today
  );
}

function button(text, onclick, className = "button") {
  const element = make("button", className, text);

  element.type = "button";
  element.addEventListener("click", onclick);
  return element;
}

function setDraft(id, draft) {
  drafts.set(id, { ...draftOf(id), ...draft });
  drawn = { ...drawn, stale: true };
  render();
}

/* ---- The list ---- */

function shown() {
  const matching = items.filter((item) => statusOf(item) === filter);

  // Pending by launch, soonest first; decided by the latest decision.
  return filter === "Pending"
    ? matching.sort((a, b) =>
        (a.launch ?? "9999").localeCompare(b.launch ?? "9999"),
      )
    : matching.sort((a, b) => (b.decided ?? "").localeCompare(a.decided ?? ""));
}

function entryOf(item) {
  const id = item.sbd_row_id;
  const kept = entries.get(id);

  if (kept?.etag === item.sbd_etag) return kept.element;

  const element = make("li");
  const open = button("", () => select(id, true), "entry");
  const when = make(
    "span",
    isLate(item) ? "late" : "",
    isLate(item)
      ? `Launch was ${dayText(item.launch)}`
      : item.launch
        ? `Launches ${dayText(item.launch)}`
        : "No launch date",
  );

  open.append(
    make("strong", "", item.campaign || "Untitled"),
    make("span", "", item.requester || "Unknown"),
    make(
      "span",
      "entry-budget",
      item.budget == null ? "No budget" : money(item.budget),
    ),
    when,
  );
  element.append(open);
  entries.set(id, { etag: item.sbd_etag, element });
  return element;
}

// Changes only what moved, so the rest keeps its focus, and slides it there.
function drawList(visible) {
  const list = $("list");
  const nodes = visible.map(entryOf);
  const before = new Map(
    [...list.children].map((each) => [each, each.offsetTop]),
  );

  for (const each of [...list.children]) {
    if (!nodes.includes(each)) each.remove();
  }
  nodes.forEach((node, at) => {
    if (list.children[at] !== node) {
      list.insertBefore(node, list.children[at] ?? null);
    }
  });
  if (!theme.still.matches) {
    for (const node of nodes) {
      const moved = before.has(node) ? before.get(node) - node.offsetTop : 0;

      if (moved) {
        node.animate(
          [{ transform: `translateY(${moved}px)` }, { transform: "none" }],
          { duration: 400, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
        );
      }
    }
  }
  visible.forEach((item, at) => {
    nodes[at].firstChild.setAttribute(
      "aria-current",
      String(item.sbd_row_id === selected),
    );
  });
}

/* ---- The request beside it ---- */

function ring(status) {
  const box = make("div");

  box.innerHTML = `<svg class="ring" viewBox="0 0 40 40" aria-hidden="true">
    <circle cx="20" cy="20" r="17" />
    <circle class="ring-fill" cx="20" cy="20" r="17" pathLength="1" />
    <path class="ring-mark" pathLength="1" />
  </svg>`;
  box
    .querySelector("path")
    .setAttribute(
      "d",
      status === "Declined"
        ? "M14 14l12 12M26 14l-12 12"
        : "M13 20.5l5 5 9.5-10.5",
    );
  return box.firstChild;
}

function poster(item) {
  const card = make("div", "poster");
  const top = make("div", "poster-top");
  const channels = make("div", "poster-channels");
  const foot = make("div", "poster-foot");
  const dates = make("div", "poster-dates");

  top.append(make("span", "", item.goal || "No goal"), ring(statusOf(item)));
  for (const name of [item.channels ?? []].flat()) {
    channels.append(make("span", "", name));
  }
  dates.append(make("p", "", datesOf(item) || "No launch date"));
  if (isLate(item)) dates.append(make("p", "", "Launch date has passed"));
  foot.append(
    make(
      "p",
      "poster-budget",
      item.budget == null ? "No budget" : money(item.budget),
    ),
    dates,
  );

  const name = make("h2", "poster-name", item.campaign || "Untitled");

  name.tabIndex = -1;
  card.append(top, name);
  if (item.audience) {
    card.append(make("p", "poster-audience", `For ${item.audience}`));
  }
  card.append(channels, foot);
  return card;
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

// Declining asks for a reason first.
function reasonForm(item) {
  const id = item.sbd_row_id;
  const label = make("label", "", "Reason");
  const note = make("textarea", "input");
  const actions = make("div", "actions");
  const confirm = button(
    "Decline request",
    () => decide(item, decision("Declined", note.value.trim())),
    "button primary",
  );

  note.id = "note";
  note.maxLength = 1000;
  note.value = draftOf(id).note ?? "";
  label.htmlFor = note.id;
  confirm.disabled = !note.value.trim();
  note.addEventListener("input", () => {
    // Kept without a redraw, which would lose the cursor.
    drafts.set(id, { ...draftOf(id), note: note.value });
    confirm.disabled = !note.value.trim();
  });
  actions.append(
    button("Cancel", () => {
      setDraft(id, { declining: false, error: "" });
      $("detail").querySelector(".actions button").focus();
    }),
    confirm,
  );
  return [label, note, actions];
}

function decisionBar(item) {
  const id = item.sbd_row_id;
  const draft = draftOf(id);
  const status = statusOf(item);
  const bar = make("div", "decide");

  if (draft.error) {
    const line = make("p", "error-line", draft.error);

    line.setAttribute("role", "alert");
    bar.append(line);
  }

  if (status !== "Pending") {
    const outcome = make("div", "outcome");
    const text = make("p", "", dayText(item.decided));

    text.prepend(make("span", "status", status), " ");
    outcome.append(
      text,
      button("Reopen", () =>
        decide(item, { status: null, note: null, decided: null }),
      ),
    );
    bar.append(outcome);
  } else if (draft.declining) {
    bar.append(...reasonForm(item));
  } else {
    const actions = make("div", "actions");

    actions.append(
      button("Decline", () => {
        setDraft(id, { declining: true, error: "" });
        $("note").focus();
      }),
      button(
        "Approve",
        () => decide(item, decision("Approved", null)),
        "button primary",
      ),
    );
    bar.append(actions);
  }

  if (draft.saving) {
    for (const control of bar.querySelectorAll("button, textarea")) {
      control.disabled = true;
    }
  }
  return bar;
}

function drawDetail(item) {
  const detail = $("detail");
  const id = item?.sbd_row_id;

  if (id === drawn.id && item?.sbd_etag === drawn.etag && !drawn.stale) return;

  const typing = document.activeElement?.id === "note" && $("note");
  const selection = typing && [typing.selectionStart, typing.selectionEnd];
  const status = item && statusOf(item);
  const same = id === drawn.id;
  // The ring draws itself when this request is decided, not when it's opened.
  const decided = same && drawn.status === "Pending" && status !== "Pending";

  drawn = { id, etag: item?.sbd_etag, status };
  if (!item) {
    detail.replaceChildren();
    return;
  }

  const about = make("div", "panel about");
  const body = make("div", "about-body");
  const link = item.link && materials(item.link);

  detail.dataset.status = status.toLowerCase();
  body.append(
    make(
      "p",
      "by",
      `${item.requester || "Unknown"} · ${dayText(item.sbd_created_at)}`,
    ),
    make("p", "brief", item.brief || "No brief."),
  );
  if (link) body.append(link);
  if (item.note) body.append(make("p", "reason", item.note));
  about.append(body, decisionBar(item));
  detail.replaceChildren(
    button("All requests", close, "button back"),
    poster(item),
    about,
  );
  detail.classList.toggle("enter", !same);
  detail.classList.toggle("decided", decided);

  if (same && selection && $("note")) {
    $("note").focus({ preventScroll: true });
    $("note").setSelectionRange(...selection);
  }
}

// `byUser` when it was picked from the list.
function select(id, byUser) {
  clearTimeout(advancing);
  selected = id;
  if (byUser) opened = true;
  render();

  const top = $("detail").getBoundingClientRect().top;

  if (narrow.matches) scrollTo(0, 0);
  else if (top < 0) scrollBy(0, top - 24);
  if (byUser && narrow.matches) {
    $("detail").querySelector("h2")?.focus({ preventScroll: true });
  }
}

// Back to the list, on a narrow page.
function close() {
  const id = selected;

  clearTimeout(advancing);
  opened = false;
  // One decided here isn't in this list any more.
  if (!shown().some((item) => item.sbd_row_id === id)) selected = null;
  render();
  entries.get(id)?.element.firstChild.focus();
}

/* ---- The page ---- */

function render() {
  const visible = shown();

  if (!itemOf(selected)) selected = visible[0]?.sbd_row_id ?? null;
  if (!selected) opened = false;

  const item = itemOf(selected);
  const total = visible.reduce((sum, each) => sum + (each.budget ?? 0), 0);

  drawList(visible);
  drawDetail(item);
  $("desk").hidden = !item;
  $("desk").dataset.opened = String(opened);
  $("total").textContent = money(total);
  $("summary").textContent =
    `${visible.length} ${filter.toLowerCase()} ${visible.length === 1 ? "request" : "requests"}`;
  $("empty").hidden = !!item;
  $("empty").textContent = loaded
    ? `No ${filter.toLowerCase()} requests.`
    : "Loading…";

  for (const each of filterButtons) {
    const name = each.dataset.filter;
    const count = items.filter((one) => statusOf(one) === name).length;
    const badge = each.querySelector("span");

    badge.textContent = count;
    badge.hidden = count === 0;
    each.setAttribute("aria-pressed", String(name === filter));
  }
}

const decision = (status, note) => ({
  status,
  note,
  decided: new Date().toISOString(),
});

// On to the next request, once the decision has been seen.
function advance(id, at) {
  clearTimeout(advancing);
  advancing = setTimeout(() => {
    if (selected !== id) return;

    const visible = shown();
    const inside = $("detail").contains(document.activeElement);

    select((visible[at] ?? visible.at(-1))?.sbd_row_id ?? null);
    if (inside || document.activeElement === document.body) {
      $("detail").querySelector("h2")?.focus({ preventScroll: true });
    }
  }, 1200);
}

async function decide(item, values) {
  const id = item.sbd_row_id;
  const at = shown().findIndex((each) => each.sbd_row_id === id);

  setDraft(id, { saving: true, error: "" });
  try {
    // With the etag, a request that changed since it was shown isn't decided.
    const row = await requests.update(id, {
      ...values,
      sbd_etag: item.sbd_etag,
    });

    drafts.delete(id);
    upsert(items, row);
    if (selected === id) drawn.stale = true;
    render();
    if (selected === id) advance(id, Math.max(at, 0));
  } catch (error) {
    // Show it as it is now, next to why it wasn't saved.
    try {
      upsert(items, await requests.get(id));
    } catch {
      // What's shown stays.
    }
    setDraft(id, { saving: false, error: error.message });
  }
}

function showNotice(message) {
  $("notice").textContent = message;
  $("notice").hidden = !message;
  // Nothing to say under it until requests have loaded.
  if (message && !loaded) $("empty").hidden = true;
}

async function load() {
  try {
    items = await readAll(requests);
    loaded = true;
    showNotice("");
    render();
    return true;
  } catch (error) {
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
    entries.delete(change.id);
  } else {
    upsert(items, change.row);
  }
  render();
}

for (const each of filterButtons) {
  each.addEventListener("click", () => {
    filter = each.dataset.filter;
    opened = false;
    select(shown()[0]?.sbd_row_id ?? null);
  });
}

async function start() {
  requests = window.stackboard.table(tableId);
  if (await load()) requests.subscribe(applyChange);
}

render();

if (!window.stackboard) {
  showNotice("Open this app in Stackboard to see requests.");
} else if (!tableId.startsWith("tbl")) {
  showNotice("Set this app's CAMPAIGN_TABLE variable to the table's ID.");
} else {
  start();
}
