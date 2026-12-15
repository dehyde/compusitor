// One working copy per tab. Account saves and the history of edits are separate.
const key = 'compusitor-draft-v1';

export function readDraft() {
  const fallback = window.history.state?.[key];
  if (fallback) return fallback;
  try {
    const draft = window.sessionStorage.getItem(key);
    if (draft) return JSON.parse(draft);
  } catch {
    // Storage can be blocked in embedded browsers.
  }
  try {
    return JSON.parse(window.localStorage.getItem('box-matrix-playground-v1'));
  } catch {
    return null;
  }
}

export function rememberDraft(design) {
  // Save the actual displayed values, including intermediate slider and drag
  // positions. Waiting for unload loses the last edit on mobile.
  const history = window.history;
  if (!history.state?.[key]) {
    try {
      window.sessionStorage.setItem(key, JSON.stringify(design));
      return;
    } catch {
      // A history entry also survives reload, without putting data in the URL.
    }
  }
  try {
    history.replaceState({ ...history.state, [key]: design }, '');
  } catch {
    // Keep the editor usable even when both forms of storage are unavailable.
  }
}
