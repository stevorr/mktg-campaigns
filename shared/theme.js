// Light or dark: what the user chose, or else what their device uses. Runs in
// the head, so the page never shows in the wrong one.
const theme = (() => {
  const root = document.documentElement;
  const dark = matchMedia("(prefers-color-scheme: dark)");
  const still = matchMedia("(prefers-reduced-motion: reduce)");

  function saved() {
    try {
      return localStorage.getItem("theme");
    } catch {
      return null;
    }
  }

  const current = () => root.dataset.theme ?? (dark.matches ? "dark" : "light");

  function set(name) {
    root.dataset.theme = name;
    try {
      localStorage.setItem("theme", name);
    } catch {
      // It lasts until the page closes.
    }
  }

  // The new theme spreads out from the button.
  function toggle(button, done) {
    const next = current() === "dark" ? "light" : "dark";
    const apply = () => {
      set(next);
      done();
    };

    if (!document.startViewTransition || still.matches) return apply();

    const box = button.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    const radius = Math.hypot(
      Math.max(x, innerWidth - x),
      Math.max(y, innerHeight - y),
    );

    document
      .startViewTransition(apply)
      .ready.then(() =>
        root.animate(
          {
            clipPath: [
              `circle(0 at ${x}px ${y}px)`,
              `circle(${radius}px at ${x}px ${y}px)`,
            ],
          },
          {
            duration: 500,
            easing: "cubic-bezier(0.4, 0, 0.2, 1)",
            pseudoElement: "::view-transition-new(root)",
          },
        ),
      )
      .catch(() => {});
  }

  if (["light", "dark"].includes(saved())) root.dataset.theme = saved();

  return { current, toggle, still, device: dark };
})();
