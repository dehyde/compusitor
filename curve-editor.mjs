import { homeCamera, orbit } from './vendor/color-coordinates/camera.mjs';
import { clamp } from './vendor/color-coordinates/model.mjs';
import { curvePlot, plotSize, grabPoint, dragPoint } from './palette.mjs';

const arrowOffsets = {
  ArrowRight: [1, 0],
  ArrowLeft: [-1, 0],
  ArrowDown: [0, 1],
  ArrowUp: [0, -1],
};

export function createCurveEditor({ getSettings, edit, commit, cancel }) {
  const byId = (id) => document.getElementById(id);
  const plot = byId('plot-wrap');
  const handles = byId('plot-handles');
  const camera = homeCamera();
  const fingers = new Map();
  let gesture = null;
  let pinch = null;

  for (const [i, name] of ['Start', 'Handle 1', 'Handle 2', 'End'].entries()) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'plot-point';
    button.dataset.point = i;
    button.setAttribute('aria-label', name + ' curve point. Move with arrow keys.');
    button.title = name + ' · drag or use arrow keys';
    handles.append(button);
  }

  function render(output) {
    const settings = getSettings();
    const scene = curvePlot(settings, camera, output);
    byId('mini-plot').innerHTML = scene.svg;
    if (!byId('palette-dialog').open) return;
    byId('plot').innerHTML = scene.svg;
    scene.handles.forEach(([x, y], i) => {
      const point = handles.children[i];
      point.style.left = (100 * x) / plotSize.width + '%';
      point.style.top = (100 * y) / plotSize.height + '%';
      point.style.setProperty('--point', settings.stops[i]);
    });
    byId('gamut-note').hidden = !scene.clipped;
    byId('zoom-out').disabled = camera.zoom <= 0.1;
    byId('zoom-in').disabled = camera.zoom >= 3;
  }
  function zoom(value) {
    camera.zoom = clamp(value, 0.1, 3);
    render();
  }
  function home() {
    Object.assign(camera, homeCamera());
    render();
  }
  byId('zoom-out').onclick = () => zoom(camera.zoom / 1.35);
  byId('zoom-in').onclick = () => zoom(camera.zoom * 1.35);
  byId('reset-view').onclick = home;

  function finish(revert) {
    const active = gesture;
    gesture = null;
    if (!active || !active.moved) return;
    if (active.grab) {
      if (revert) cancel();
      else commit();
    } else if (revert) {
      Object.assign(camera, active.camera);
      render();
    }
  }

  function fingerDistance() {
    const [a, b] = fingers.values();
    return Math.max(1, Math.hypot(a[0] - b[0], a[1] - b[1]));
  }

  // The plot owns touch dragging and pinching. Suppress compatibility mouse
  // gestures here so the next tap on a toolbar button is handled normally.
  plot.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
  plot.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const touch = e.pointerType === 'touch';
    if (touch) fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (pinch || (touch && fingers.size === 2)) {
      plot.setPointerCapture(e.pointerId);
      if (!pinch) {
        finish(true);
        pinch = { distance: fingerDistance(), zoom: camera.zoom };
      }
      return;
    }
    if (gesture) return;
    plot.setPointerCapture(e.pointerId);
    const point = e.target.closest('[data-point]');
    (point ?? plot).focus({ preventScroll: true });
    gesture = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      moved: false,
      camera: { ...camera },
      grab: point ? grabPoint(getSettings(), camera, Number(point.dataset.point)) : null,
    };
    if (gesture.grab?.constrained) gesture.grab.slice = e.shiftKey;
  });
  plot.addEventListener('pointermove', (e) => {
    if (fingers.has(e.pointerId)) fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (pinch) {
      if (fingers.size === 2 && !pinch.waiting)
        zoom((pinch.zoom * fingerDistance()) / pinch.distance);
      return;
    }
    if (!gesture || gesture.id !== e.pointerId) return;
    let { grab, x, y } = gesture;
    if (grab?.constrained && Boolean(grab.slice) !== e.shiftKey) {
      // Re-anchor at the current point when changing the drag plane mid-gesture.
      grab = gesture.grab = grabPoint(getSettings(), camera, grab.index);
      grab.slice = e.shiftKey;
      x = gesture.x = gesture.lastX ?? x;
      y = gesture.y = gesture.lastY ?? y;
    }
    const dx = e.clientX - x,
      dy = e.clientY - y;
    if (!gesture.moved && Math.hypot(dx, dy) < 1) return;
    gesture.moved = true;
    gesture.lastX = e.clientX;
    gesture.lastY = e.clientY;
    if (grab) {
      const ratio = plotSize.width / plot.getBoundingClientRect().width;
      edit(dragPoint(grab, dx * ratio, dy * ratio));
    } else {
      Object.assign(camera, gesture.camera);
      orbit(camera, dx, dy);
      render();
    }
  });

  function release(e) {
    fingers.delete(e.pointerId);
    if (pinch) {
      if (fingers.size === 0) pinch = null;
      else pinch.waiting = true;
    }
    if (gesture?.id === e.pointerId) finish(e.type !== 'pointerup');
  }
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
    plot.addEventListener(type, release);
  plot.addEventListener('keydown', (e) => {
    if (gesture || pinch) {
      if (e.key === 'Escape') {
        e.preventDefault();
        finish(true);
      }
      return;
    }
    const direction = arrowOffsets[e.key];
    const point = e.target.closest('[data-point]');
    if (direction) {
      e.preventDefault();
      const [dx, dy] = direction;
      if (point) {
        const step = e.shiftKey ? 8 : 2;
        const grab = grabPoint(getSettings(), camera, Number(point.dataset.point));
        edit(dragPoint(grab, dx * step, dy * step));
        commit();
      } else {
        orbit(camera, dx * 10, dy * 10);
        render();
      }
    } else if (e.key === 'Home') {
      e.preventDefault();
      home();
    }
  });
  byId('palette-dialog').addEventListener('close', () => {
    finish(false);
    fingers.clear();
    pinch = null;
  });
  return render;
}
