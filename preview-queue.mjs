// Fourthwall accepts five customizations and twenty upload URLs per shop
// per minute. Keep only the most recent edit, never a backlog of designs.
export function createPreviewQueue(run) {
  const history = [];
  let timer,
    pending,
    blockedUntil = 0;
  function cancel() {
    clearTimeout(timer);
    pending = null;
  }
  function delay(files) {
    const now = Date.now();
    let remaining = 20 - files;
    let wait = blockedUntil - now;
    for (const [i, event] of history.entries()) {
      if (event.at + 61000 <= now) break;
      remaining -= event.files;
      if (i >= 4 || remaining < 0) {
        wait = Math.max(wait, event.at + 61000 - now);
        break;
      }
    }
    return Math.max(0, wait);
  }
  return {
    cancel,
    record(files) {
      history.unshift({ files, at: Date.now() });
      history.length = Math.min(history.length, 5);
    },
    pause() {
      blockedUntil = Date.now() + 61000;
    },
    schedule(key, files, immediate) {
      if (pending?.key === key) return pending.note;
      cancel();
      const wait = delay(files);
      const note =
        wait > 1000
          ? 'Fourthwall limit reached. The latest edit will render automatically.'
          : 'Updating Fourthwall preview…';
      pending = { key, note };
      timer = setTimeout(
        () => {
          pending = null;
          run(key);
        },
        Math.max(wait, immediate ? 0 : 1200),
      );
      return note;
    },
  };
}
