/*
 * Startup check: shows errors on the page, so a failed start is never just an empty window.
 * Loaded first, and independent of all other files.
 */

const StartupCheck = {
  started: false,   // main.js sets this once Eagle has started the plugin
  waitSeconds: 8,

  /** Listens for errors and for a start that never happens. */
  watch() {
    // "true" also catches files that could not be loaded.
    window.addEventListener('error', (event) => {
      const file = event.target && event.target.tagName === 'SCRIPT' ? event.target.src : '';
      if (file) this.show(`Could not load ${file}`);
      else if (event.message) this.show(`${event.message} (${event.filename}, line ${event.lineno})`);
    }, true);
    window.addEventListener('unhandledrejection', (event) => {
      this.show(event.reason && event.reason.stack ? event.reason.stack : String(event.reason));
    });
    setTimeout(() => {
      if (!this.started) this.show('Eagle has not started the plugin. Was the page opened outside Eagle?');
    }, this.waitSeconds * 1000);
  },

  /** Adds a message at the bottom of the window. The text can be selected and copied. */
  show(message) {
    const line = document.createElement('pre');
    line.className = 'startupError';
    line.textContent = `Eagle Trainer error: ${message}`;
    (document.body || document.documentElement).append(line);
  },
};

StartupCheck.watch();
