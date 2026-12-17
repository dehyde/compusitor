import { motifGroups, motifMix } from './flat.mjs';

const labels = Object.keys(motifGroups);
export function balanceStops(settings) {
  const groups = motifMix(settings.motifs, settings.motifBalance);
  // Display legacy balances in the new groups, keeping each motif's weight.
  const weights = groups.length === labels.length ? groups.map((g) => g.share)
    : labels.map((label) => groups.reduce((sum, { members, share }) => {
        const moved = members.filter((m) => motifGroups[label].includes(m)).length;
        return moved ? sum + share * moved / members.length : sum;
      }, 0));
  const active = labels.flatMap((label, i) =>
    settings.motifs.some((m) => motifGroups[label].includes(m)) ? [i] : []);
  // Round cumulative boundaries to keep the total at 100 and empty groups at zero.
  let total = 0, previous = 0;
  const shares = weights.map((weight) => {
    total += weight;
    const end = Math.round(total * 100);
    const share = end - previous;
    previous = end;
    return share;
  });
  return { active, shares };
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
    const stops = active.slice(1).map((_, i) => boundary(i));
    const closest = stops.reduce((a, b) => Math.abs(x - a) <= Math.abs(x - b) ? a : b);
    // A zero share can stack two or three handles. Pull the outside one
    // in the direction of travel so a collapsed group can always reopen.
    const first = stops.indexOf(closest), last = stops.lastIndexOf(closest);
    const i = x > closest ? last : first;
    const joined = first !== last && (handles.includes(e.target) || Math.abs(x - closest) < 0.5);
    drag = { i, id: e.pointerId, start: x, first, last, joined };
    track.setPointerCapture(e.pointerId);
    handles[i].focus({ preventScroll: true });
    if (!joined) move(i, x);
  };
  track.onpointermove = (e) => {
    if (drag?.id !== e.pointerId) return;
    const x = position(e);
    if (drag.joined) {
      if (Math.abs(drag.start - x) <= 0.5) return;
      drag.i = x < drag.start ? drag.first : drag.last;
      drag.joined = false;
      handles[drag.i].focus({ preventScroll: true });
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
    track.style.setProperty('--bands-end', shares[0] + shares[1] + '%');
    track.style.setProperty('--patterns-end', 100 - shares[3] + '%');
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
