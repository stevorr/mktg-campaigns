// The table both apps use. This app makes it on first run; approvals/app.js
// names it by ID.
let requests;

const $ = (id) => document.getElementById(id);
const form = $("form");
const next = $("next");
const viewButtons = document.querySelectorAll("[data-view]");
const stepButtons = document.querySelectorAll("[data-step]");
const steps = document.querySelectorAll(".step");

// The fields each step asks for.
const stepFields = [
  ["campaign", "requester", "goal", "audience"],
  ["channels", "budget", "launch", "end"],
  ["brief", "link"],
];

let items = [];
let loaded = false;
// "new" or "list".
let view = "new";
let step = 1;
let saving = false;
// Whether the form was just sent, and so is replaced by a confirmation.
let submitted = false;

// Runs an entrance again on something that's already on the page.
function replay(element, className) {
  element.classList.remove(className);
  void element.offsetWidth;
  element.classList.add(className);
}

/* ---- Views and steps ---- */

function show(name) {
  view = name;
  $("new").hidden = view !== "new";
  $("requests").hidden = view !== "list";
  form.hidden = submitted;
  $("sent").hidden = !submitted;
  for (const each of viewButtons) {
    each.setAttribute("aria-pressed", String(each.dataset.view === view));
  }
  if (view === "list") replay($("list"), "enter");
}

function drawNext() {
  next.textContent = saving
    ? "Submitting…"
    : step < 3
      ? "Continue"
      : "Submit request";
  next.disabled = saving || (step === 3 && !requests);
  $("back").disabled = saving || step === 1;
}

function showStep(to, focus = true) {
  form.dataset.direction = to < step ? "back" : "forward";
  step = to;
  steps.forEach((each, at) => {
    each.classList.toggle("current", at + 1 === step);
    each.inert = at + 1 !== step;
  });
  for (const each of stepButtons) {
    const at = Number(each.dataset.step);

    each.parentElement.classList.toggle("done", at <= step);
    if (at === step) each.setAttribute("aria-current", "step");
    else each.removeAttribute("aria-current");
  }
  $("save-error").textContent = "";
  drawNext();
  if (focus) $(`title-${step}`).focus();
}

// Marks what's wrong in a step, and goes to it. True if nothing is.
function passes(number) {
  const errors = check(read());
  const names = stepFields[number - 1];

  for (const name of names) setError(name, errors[name] || "");

  const wrong = names.find((name) => errors[name]);

  if (!wrong) return true;
  if (number !== step) showStep(number, false);
  ($(wrong).querySelector("input") ?? $(wrong)).focus();
  return false;
}

// Back is always fine; forward only past steps that are filled in.
function goTo(to) {
  for (let at = step; at < to; at += 1) if (!passes(at)) return;
  if (to !== step) showStep(to);
}

/* ---- The card that fills in ---- */

let shownBudget = 0;
let counting = 0;

function countTo(amount) {
  const from = shownBudget;
  const started = performance.now();

  cancelAnimationFrame(counting);

  function frame(now) {
    const part = theme.still.matches ? 1 : Math.min(1, (now - started) / 450);
    const eased = 1 - (1 - part) ** 3;

    shownBudget =
      part === 1 ? amount : Math.round(from + (amount - from) * eased);
    $("card-budget").textContent = money(shownBudget);
    if (part < 1) counting = requestAnimationFrame(frame);
  }

  frame(started);
}

function setText(id, text, placeholder) {
  $(id).textContent = text || placeholder;
  $(id).classList.toggle("unset", !text);
}

function drawChannels(channels) {
  const box = $("card-channels");

  for (const chip of [...box.children]) {
    if (!channels.includes(chip.textContent)) chip.remove();
  }
  // Only new ones are added, so only they animate.
  for (const name of channels) {
    if (![...box.children].some((chip) => chip.textContent === name)) {
      box.append(make("span", "pop", name));
    }
  }
}

function drawCard() {
  const values = read();
  const errors = check(values);
  const needed = Object.keys(values).filter(
    (name) => !["end", "link"].includes(name),
  );
  const filled = needed.filter((name) => !errors[name]).length;

  setText("card-goal", values.goal, "Goal");
  setText("card-name", values.campaign, "Untitled campaign");
  setText("card-audience", values.audience && `For ${values.audience}`, "");
  setText(
    "card-dates",
    [values.launch, values.end].filter(Boolean).map(dayText).join(" – "),
    "No launch date",
  );
  $("card-budget").classList.toggle("unset", values.budget === null);
  countTo(values.budget ?? 0);
  drawChannels(values.channels);
  $("ring").style.strokeDashoffset = String(1 - filled / needed.length);
}

/* ---- Who's asking ---- */

// Nobody on an external link, where the header is the same without it.
const user = window.stackboard?.user ?? null;

function initials(name) {
  const words = name.split(/\s+/).filter(Boolean);
  const ends = words.length > 1 ? [words[0], words.at(-1)] : words;

  return ends.map((word) => [...word][0].toUpperCase()).join("");
}

function drawUser() {
  if (!user) return;

  $("user-name").textContent = user.name;
  $("user-picture").textContent = initials(user.name);
  if (user.avatarUrl) {
    const picture = make("img");

    picture.alt = "";
    // The initials stay if it can't load.
    picture.addEventListener("load", () =>
      $("user-picture").replaceChildren(picture),
    );
    picture.src = user.avatarUrl;
  }
  $("user").hidden = false;
}

function drawTheme() {
  $("theme").setAttribute(
    "aria-label",
    theme.current() === "dark" ? "Use light mode" : "Use dark mode",
  );
  $("theme").dataset.now = theme.current();
}

/* ---- Past requests ---- */

// Each request's status when last drawn, to animate only what changed.
const drawn = new Map();

function drawItem(item, at) {
  const row = make("li", "request");
  const head = make("div", "request-head");
  const foot = make("div", "request-foot");
  const track = make("div", "track");
  const status = statusOf(item);
  const before = drawn.get(item.sbd_row_id);

  row.style.setProperty("--at", Math.min(at, 8));
  row.dataset.status = status.toLowerCase();
  if (loaded && before !== status) row.classList.add("changed");
  drawn.set(item.sbd_row_id, status);

  head.append(
    make("h3", "", item.campaign || "Untitled"),
    make("span", "status", status),
  );
  foot.append(
    make(
      "p",
      "",
      [item.goal, item.launch && `Launches ${dayText(item.launch)}`]
        .filter(Boolean)
        .join(" · "),
    ),
    make(
      "p",
      "request-budget",
      item.budget == null ? "No budget" : money(item.budget),
    ),
  );
  for (const [name, date] of [
    ["Submitted", item.sbd_created_at],
    ["In review"],
    [status === "Pending" ? "Decision" : status, item.decided],
  ]) {
    const stage = make("div", "stage");

    stage.append(make("span", "", name), make("small", "", dayText(date)));
    track.append(stage);
  }
  row.append(head, foot, track);
  if (status === "Declined" && item.note) {
    row.append(make("p", "reason", item.note));
  }
  return row;
}

function render() {
  const newest = [...items].sort((a, b) =>
    b.sbd_created_at.localeCompare(a.sbd_created_at),
  );

  // Only a change in this render animates.
  $("list").classList.remove("enter");
  $("list").replaceChildren(...newest.map(drawItem));
  $("empty").textContent = loaded ? "No requests yet." : "Loading…";
  $("empty").hidden = items.length > 0;
  $("count").textContent = items.length;
  $("count").hidden = items.length === 0;
}

async function load() {
  try {
    items = await readAll(requests);
    // Drawn before it counts as loaded, so the first rows aren't changes.
    render();
    loaded = true;
    render();
  } catch (error) {
    if (!loaded) $("empty").textContent = error.message;
  }
}

// Decisions, and requests added elsewhere.
function applyChange(change) {
  if (change.type === "reset") {
    load();
    return;
  }
  if (change.type === "delete") {
    items = items.filter((each) => each.sbd_row_id !== change.id);
  } else {
    upsert(items, change.row);
  }
  render();
}

/* ---- The form ---- */

// "YYYY-MM-DD", or "" for none.
const dates = { launch: "", end: "" };
const dateNames = { launch: "Launch date", end: "End date" };

function drawDate(name) {
  const day = dates[name];
  const text = day
    ? datePicker.written(day, { dateStyle: "medium" })
    : "Choose a date";

  $(name).textContent = text;
  $(name).classList.toggle("empty", !day);
  $(name).setAttribute("aria-haspopup", "dialog");
  $(name).setAttribute("aria-label", `${dateNames[name]}: ${text}`);
}

for (const name of Object.keys(dates)) {
  $(name).addEventListener("click", () =>
    datePicker.toggle({
      key: name,
      anchor: () => $(name),
      label: dateNames[name],
      value: dates[name],
      onpick: (day) => {
        dates[name] = day;
        drawDate(name);
        setError(name, "");
        // It may have been wrong only next to the other date.
        if (name === "launch") setError("end", "");
        drawCard();
      },
    }),
  );
}

// An error under its field, or "" to take it away.
function setError(name, message) {
  const control = $(name);
  const field = control.closest(".field");

  field.querySelector(".error-line")?.remove();
  control.removeAttribute("aria-invalid");
  control.removeAttribute("aria-describedby");
  if (!message) return;

  const line = document.createElement("p");

  line.id = `${name}-error`;
  line.className = "error-line";
  line.textContent = message;
  field.append(line);
  control.setAttribute("aria-invalid", "true");
  control.setAttribute("aria-describedby", line.id);
}

function isWebLink(value) {
  try {
    return ["http:", "https:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

function read() {
  const data = new FormData(form);
  const text = (name) => (data.get(name) ?? "").trim();
  const budget = text("budget").replace(/[$,\s]/g, "");

  return {
    campaign: text("campaign"),
    requester: text("requester"),
    goal: text("goal"),
    audience: text("audience"),
    channels: data.getAll("channels"),
    budget: /^(\d+\.?\d*|\.\d+)$/.test(budget) ? Number(budget) : null,
    launch: dates.launch,
    end: dates.end || null,
    brief: text("brief"),
    link: text("link") || null,
  };
}

// What's wrong, by field, in the order they're shown.
function check(values) {
  return {
    campaign: !values.campaign && "Enter a campaign name.",
    requester: !values.requester && "Enter your name.",
    goal: !values.goal && "Choose a goal.",
    audience: !values.audience && "Enter a target audience.",
    channels: !values.channels.length && "Choose at least one channel.",
    budget: values.budget === null && "Enter an amount, such as 5,000.",
    launch: !values.launch
      ? "Choose a launch date."
      : values.launch < datePicker.today() && "Choose today or later.",
    end:
      values.end &&
      values.end < values.launch &&
      "Choose the launch date or later.",
    brief: !values.brief && "Enter a brief.",
    link:
      values.link &&
      !isWebLink(values.link) &&
      "Enter a full link, starting with https://.",
  };
}

form.addEventListener("input", (event) => {
  setError(event.target.name, "");
  drawCard();
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (saving) return;
  if (step < 3) return goTo(step + 1);
  if (!requests || ![1, 2, 3].every(passes)) return;

  const values = read();

  saving = true;
  drawNext();
  $("save-error").textContent = "";
  try {
    // No status: that's the approvals app's to set, and empty is pending.
    upsert(items, await requests.insert(values));
    render();
    submitted = true;
    $("card").classList.add("sent-card");
    show(view);
    $("sent-title").focus();
  } catch (error) {
    $("save-error").textContent = error.message;
  }
  saving = false;
  drawNext();
});

function reset() {
  form.reset();
  form.elements.requester.value = user?.name ?? "";
  for (const name of Object.keys(dates)) {
    dates[name] = "";
    drawDate(name);
  }
  submitted = false;
  $("card").classList.remove("sent-card");
  showStep(1, false);
  drawCard();
}

function startNew() {
  reset();
  show("new");
  $("campaign").focus();
}

$("back").addEventListener("click", () => goTo(step - 1));
for (const each of stepButtons) {
  each.addEventListener("click", () => goTo(Number(each.dataset.step)));
}
$("again").addEventListener("click", startNew);
$("view").addEventListener("click", () => {
  reset();
  show("list");
  document.querySelector('[data-view="list"]').focus();
});
for (const each of viewButtons) {
  each.addEventListener("click", () => {
    if (submitted) reset();
    show(each.dataset.view);
  });
}
$("theme").addEventListener("click", () => theme.toggle($("theme"), drawTheme));
theme.device.addEventListener("change", drawTheme);

function unavailable(message) {
  $("notice").textContent = message;
  $("notice").hidden = false;
  $("empty").textContent = "No requests to show.";
}

async function start() {
  try {
    requests = await window.stackboard.create("campaign-requests", {
      campaign: "text",
      requester: "text",
      goal: "text",
      audience: "text",
      channels: "json",
      budget: "number",
      launch: "date",
      end: "date",
      brief: "text",
      link: "text",
      // Set by the approvals app.
      status: "text",
      note: "text",
      decided: "date",
    });
    drawNext();
  } catch (error) {
    unavailable(error.message);
    return;
  }
  await load();
  requests.subscribe(applyChange);
}

drawUser();
drawTheme();
reset();

if (window.stackboard) start();
else unavailable("Open this app in Stackboard to submit a request.");
