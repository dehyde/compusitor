import { motifGroups, motifMix } from './flat.mjs';

const labels = Object.keys(motifGroups);
export function balanceStops(settings) {
  const groups = motifMix(settings.motifs, settings.motifBalance);
  const active = groups.flatMap(({ members }, i) => (members.length ? [i] : []));
  const left = Math.round(100 * groups[0].share);
  // Round cumulative boundaries so a tied half-percent cannot make the
  // middle group negative when only shapes and patterns are enabled.
  const right = Math.round(100 * (groups[0].share + groups[1].share));
  return { active, shares: [left, right - left, 100 - right] };
}

export function setupBalance({ getState, begin, commit, draw, change }) {
  const track = document.getElementById('balance-track');
  const reset = document.getElementById('balance-reset');
  const handles = [...track.querySelectorAll('[role=slider]')];
  const outputs = [...document.querySelectorAll('#balance-values output')];
  let active, shares, drag;
  reset.onclick = () => change({ motifBalance: null });
  const boundary = (i) => shares.slice(0, active[i] + 1).reduce((a, b) => a + b, 0);
  const lower = (i) => (i === 0 ? 0 : boundary(i - 1));
  const upper = (i) => (i === active.length - 2 ? 100 : boundary(i + 1));
  function move(i, value) {
    const to = Math.max(lower(i), Math.min(upper(i), Math.round(value)));
    const delta = to - boundary(i);
    if (!delta) return;
    begin();
    const next = [...shares];
    next[active[i]] += delta;
    next[active[i + 1]] -= delta;
    getState().motifBalance = next;
    draw();
  }
  const position = (e) => {
    const rect = track.getBoundingClientRect();
    return (100 * (e.clientX - rect.left)) / rect.width;
  };
  track.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0 || active.length < 2) return;
    const x = position(e);
    const i = active.length === 2 || x <= (boundary(0) + boundary(1)) / 2 ? 0 : 1;
    drag = {
      i,
      id: e.pointerId,
      start: x,
      joined: active.length === 3 && boundary(0) === boundary(1),
    };
    track.setPointerCapture(e.pointerId);
    handles[i].focus({ preventScroll: true });
    move(i, x);
  };
  track.onpointermove = (e) => {
    if (drag?.id !== e.pointerId) return;
    const x = position(e);
    if (drag.joined && Math.abs(drag.start - x) > 0.5) {
      drag.i = x < drag.start ? 0 : 1;
      drag.joined = false;
    }
    move(drag.i, x);
  };
  track.onlostpointercapture = () => {
    drag = null;
    commit();
  };
  handles.forEach((handle, i) => {
    handle.onkeydown = (e) => {
      const jump = e.shiftKey ? 10 : 1;
      const step = {
        ArrowLeft: -jump,
        ArrowDown: -jump,
        ArrowRight: jump,
        ArrowUp: jump,
        PageUp: 10,
        PageDown: -10,
        Home: -100,
        End: 100,
      }[e.key];
      if (!step) return;
      e.preventDefault();
      e.stopPropagation();
      move(i, boundary(i) + step);
      commit();
    };
  });

  return function render() {
    const settings = getState();
    ({ active, shares } = balanceStops(settings));
    reset.disabled = !settings.motifBalance;
    track.classList.toggle('inactive', active.length === 1);
    track.style.setProperty('--shapes', shares[0] + '%');
    track.style.setProperty('--bands-end', 100 - shares[2] + '%');
    outputs.forEach((out, i) => {
      out.value = active.includes(i) ? shares[i] + '%' : 'Off';
    });
    handles.forEach((handle, i) => {
      handle.hidden = i >= active.length - 1;
      if (handle.hidden) return;
      const left = labels[active[i]],
        right = labels[active[i + 1]];
      handle.style.left = boundary(i) + '%';
      handle.setAttribute('aria-label', left + ' and ' + right + ' balance');
      handle.setAttribute('aria-valuemin', lower(i));
      handle.setAttribute('aria-valuemax', upper(i));
      handle.setAttribute('aria-valuenow', boundary(i));
      handle.setAttribute(
        'aria-valuetext',
        left + ' ' + shares[active[i]] + '%, ' + right + ' ' + shares[active[i + 1]] + '%',
      );
    });
  };
}
