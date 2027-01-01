// The table both apps use. This app makes it on first run; approvals/app.js
// names it by ID.
let requests;

const $ = (id) => document.getElementById(id);
const form = $("form");
const submit = $("submit");
const sent = $("sent");

// "YYYY-MM-DD", or "" for none.
const dates = { launch: "", end: "" };

function drawDate(name) {
  const day = dates[name];
  const button = $(name);
  const text = day
    ? datePicker.written(day, { dateStyle: "medium" })
    : "Choose a date";

  button.textContent = text;
  button.classList.toggle("empty", !day);
  button.setAttribute("aria-haspopup", "dialog");
  button.setAttribute(
    "aria-label",
    `${name === "launch" ? "Launch date" : "End date"}: ${text}`,
  );
}

for (const name of ["launch", "end"]) {
  $(name).addEventListener("click", () =>
    datePicker.toggle({
      key: name,
      anchor: () => $(name),
      label: name === "launch" ? "Launch date" : "End date",
      value: dates[name],
      onpick: (day) => {
        dates[name] = day;
        drawDate(name);
        setError(name, "");
        // It may have been wrong only next to the other date.
        if (name === "launch") setError("end", "");
      },
    }),
  );
  drawDate(name);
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
  const text = (name) => data.get(name).trim();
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

form.addEventListener("input", (event) => setError(event.target.name, ""));

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!requests || submit.disabled) return;

  const values = read();
  const errors = check(values);

  for (const [name, message] of Object.entries(errors)) {
    setError(name, message || "");
  }

  const wrong = Object.keys(errors).find((name) => errors[name]);

  if (wrong) {
    (wrong === "channels" ? $(wrong).querySelector("input") : $(wrong)).focus();
    return;
  }

  submit.disabled = true;
  submit.textContent = "Submitting…";
  $("save-error").textContent = "";
  try {
    // No status: that's the approvals app's to set, and empty is pending.
    await requests.insert(values);
    $("sent-name").textContent = values.campaign;
    form.hidden = true;
    sent.hidden = false;
    sent.focus();
  } catch (error) {
    $("save-error").textContent = error.message;
  }
  submit.disabled = false;
  submit.textContent = "Submit request";
});

$("again").addEventListener("click", () => {
  const requester = form.elements.requester.value;

  form.reset();
  form.elements.requester.value = requester;
  for (const name of Object.keys(dates)) {
    dates[name] = "";
    drawDate(name);
  }
  sent.hidden = true;
  form.hidden = false;
  form.elements.campaign.focus();
});

function unavailable(message) {
  $("notice").textContent = message;
  $("notice").hidden = false;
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
    submit.disabled = false;
  } catch (error) {
    unavailable(error.message);
  }
}

if (window.stackboard) start();
else unavailable("Open this app in Stackboard to submit a request.");
