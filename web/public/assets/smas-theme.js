(() => {
  const key = 'smas.appearance';
  const root = document.documentElement;
  const subscribers = new Set();

  function normalize(value) {
    return value === 'dark' ? 'dark' : 'light';
  }

  let preference = 'light';
  let themeFrame;
  try {
    preference = normalize(localStorage.getItem(key));
  } catch {
    // The control still works for the current page if storage is unavailable.
  }

  function apply() {
    if (root.dataset.theme && root.dataset.theme !== preference) {
      // Apply both foreground and background colors in the same frame.
      root.dataset.themeChanging = '';
      window.cancelAnimationFrame(themeFrame);
      themeFrame = window.requestAnimationFrame(() => {
        themeFrame = window.requestAnimationFrame(() => {
          delete root.dataset.themeChanging;
        });
      });
    }
    root.dataset.theme = preference;
    const themeColor = document.querySelector('meta[name="theme-color"]');
    if (themeColor) {
      themeColor.setAttribute('content', preference === 'dark' ? '#0e1624' : '#193257');
    }
    for (const toggle of document.querySelectorAll('button[data-theme-toggle]')) {
      toggle.setAttribute('aria-checked', String(preference === 'dark'));
    }
    for (const listener of subscribers) listener();
  }

  function setPreference(value) {
    preference = normalize(value);
    try {
      localStorage.setItem(key, preference);
    } catch {
      // Keep the new selection in memory.
    }
    apply();
  }

  window.smasAppearance = {
    getPreference: () => preference,
    setPreference,
    subscribe(listener) {
      subscribers.add(listener);
      return () => subscribers.delete(listener);
    },
  };

  apply();
  window.addEventListener('storage', (event) => {
    if (event.key === key || event.key === null) {
      preference = normalize(event.newValue);
      apply();
    }
  });
  document.addEventListener('DOMContentLoaded', apply);
  document.addEventListener('click', (event) => {
    if (event.target instanceof Element && event.target.closest('button[data-theme-toggle]')) {
      setPreference(preference === 'dark' ? 'light' : 'dark');
    }
  });
})();
