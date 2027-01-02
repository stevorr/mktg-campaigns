// The top of both apps: the signed-in user and the light and dark switch.
const $ = (id) => document.getElementById(id);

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

$("theme").addEventListener("click", () => theme.toggle($("theme"), drawTheme));
theme.device.addEventListener("change", drawTheme);
drawUser();
drawTheme();
