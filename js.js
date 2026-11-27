const carouselData = new WeakMap();

function initInfiniteCarousel(sel, a, b) {
  let opt;
  if (a == null) opt = {};
  else if (typeof a === 'boolean') opt = { infinite: a, autoSpeed: b || 0 };
  else if (typeof a === 'number')
    opt = b !== undefined ? { infinite: a !== 0, autoSpeed: b || 0 } : { infinite: true, autoSpeed: a };
  else if (typeof a === 'object') opt = a;
  else opt = {};

  const o = {
    infinite: opt.infinite !== false,
    autoSpeed: opt.autoSpeed || 0,
    pagination: !!opt.pagination,
    snap: !!opt.snap,
    paginationContainer: opt.paginationContainer || null,
    animDuration: opt.animDuration !== undefined ? opt.animDuration : 400,
  };

  const nodes =
    sel instanceof Element ? [sel] : typeof sel === 'string' ? document.querySelectorAll(sel) : sel || [];
  const result = [];
  Array.prototype.forEach.call(nodes, function (el) {
    const prev = carouselData.get(el);
    if (prev) prev.destroy(); 
    const inst = createCarousel(el, o);
    carouselData.set(el, inst);
    result.push(inst);
  });
  return result.length === 1 ? result[0] : result;
}

function createCarousel(sl, o) {
  const inf = o.infinite;
  const ad = o.animDuration;
  const ac = new AbortController();
  const sig = { signal: ac.signal };

  let O = [];
  let clones = [];
  let rightFirst = null;
  let N = 0;
  let vw = 0;
  let P = 0;
  let ms = 0;
  let ctr = [];
  let ready = false;
  let pristine = true;
  let dirty = false;
  let lastSet = 0;
  let animFrame = 0;
  let animating = false;
  let dragging = false;
  let drag = null;
  let suppressClick = false;
  let rafLayout = 0;
  let settleT = 0;
  let dots = [];
  let pgEl = null;
  let pgOwned = false;
  let activeDot = -1;

  const prevStyle = {};
  function setStyle(k, v) {
    if (!(k in prevStyle)) prevStyle[k] = sl.style[k];
    sl.style[k] = v;
  }

  function remapIds(c, suffix) {
    const map = {};
    [c].concat(Array.from(c.querySelectorAll('[id]'))).forEach(function (n) {
      if (n.id) {
        map[n.id] = n.id + suffix;
        n.id = map[n.id];
      }
    });
    [c].concat(Array.from(c.querySelectorAll('[for]'))).forEach(function (n) {
      const f = n.getAttribute && n.getAttribute('for');
      if (f && map[f]) n.setAttribute('for', map[f]);
    });
  }

  function cloneSet(tag) {
    return O.map(function (el) {
      const c = el.cloneNode(true);
      c.removeAttribute('data-original');
      c.setAttribute('data-clone', '');
      c.setAttribute('aria-hidden', 'true');
      remapIds(c, '__c' + tag + '_' + Math.random().toString(36).slice(2, 6));
      c.querySelectorAll('input,select,textarea').forEach(function (n) { n.removeAttribute('name'); });
      const focusable = 'a,button,input,select,textarea,[tabindex]';
      if (c.matches(focusable)) c.tabIndex = -1;
      c.querySelectorAll(focusable).forEach(function (n) { n.tabIndex = -1; });
      clones.push(c);
      if (ro) ro.observe(c);
      return c;
    });
  }

  function clearClones() {
    clones.forEach(function (c) {
      if (ro) ro.unobserve(c);
      c.remove();
    });
    clones = [];
    rightFirst = null;
    N = 0;
  }

  function buildClones(n) {
    clearClones();
    N = n;
    const left = document.createDocumentFragment();
    const right = document.createDocumentFragment();
    for (let i = 0; i < n; i++) {
      cloneSet('L' + i).forEach(function (c) { left.appendChild(c); });
      const set = cloneSet('R' + i);
      if (i === 0) rightFirst = set[0];
      set.forEach(function (c) { right.appendChild(c); });
    }
    sl.insertBefore(left, O[0]);
    sl.appendChild(right);
  }

  function centerOf(el, base) {
    const r = el.getBoundingClientRect();
    return r.left + r.width / 2 - base;
  }

  function measure() {
    vw = sl.clientWidth;
    const base = sl.getBoundingClientRect().left + sl.clientLeft - sl.scrollLeft;
    ctr = O.map(function (el) { return centerOf(el, base); });
    P = inf && rightFirst ? centerOf(rightFirst, base) - ctr[0] : 0;
    ms = Math.max(0, sl.scrollWidth - vw);
  }

  function wrap(s) {
    if (!inf || !(P > 0)) return s;
    const lo = ctr[0] - vw / 2 - P / 2; 
    return lo + ((((s - lo) % P) + P) % P);
  }

  function setScroll(v, noWrap) {
    const w = noWrap ? v : wrap(v);
    lastSet = w;
    sl.scrollLeft = w;
    return w;
  }

  function index() {
    if (!ctr.length) return 0;
    const c = sl.scrollLeft + vw / 2;
    let best = 0;
    let bd = Infinity;
    for (let i = 0; i < ctr.length; i++) {
      let d = c - ctr[i];
      if (inf && P > 0) d = ((((d + P / 2) % P) + P) % P) - P / 2;
      d = Math.abs(d);
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }

  function targetOf(i) {
    if (!inf) return Math.max(0, Math.min(ms, ctr[i] - vw / 2));
    const base = ctr[i] - vw / 2;
    return base + Math.round((sl.scrollLeft - base) / P) * P; 
  }

  function stepAt(i) {
    const n = O.length;
    if (n < 2) return vw || 1;
    const nxt = i < n - 1 ? ctr[i + 1] : inf ? ctr[0] + P : 2 * ctr[i] - ctr[i - 1];
    return Math.max(1, nxt - ctr[i]);
  }

  function stopAnim() {
    if (animFrame) cancelAnimationFrame(animFrame);
    animFrame = 0;
    animating = false;
  }

  function animateTo(target, dur) {
    stopAnim();
    const from = sl.scrollLeft;
    const delta = target - from;
    if (!(dur > 0) || Math.abs(delta) < 0.5) {
      setScroll(target);
      updateDots();
      return;
    }
    animating = true;
    const t0 = performance.now();
    const tick = function (now) {
      const p = Math.min(1, (now - t0) / dur);
      setScroll(from + delta * (1 - Math.pow(1 - p, 3)), true);
      updateDots();
      if (p < 1) {
        animFrame = requestAnimationFrame(tick);
      } else {
        animFrame = 0;
        animating = false;
        setScroll(target);
        updateDots();
        if (dirty) layout();
      }
    };
    animFrame = requestAnimationFrame(tick);
  }

  function goTo(i, dur) {
    if (!ready) return;
    pristine = false;
    const n = O.length;
    i = inf ? ((i % n) + n) % n : Math.max(0, Math.min(n - 1, i));
    animateTo(targetOf(i), dur === undefined ? ad : dur);
  }

 function destroyPagination() {
    if (!pgEl) return;
    if (pgOwned) pgEl.remove();
    else pgEl.textContent = '';
    pgEl = null;
    dots = [];
    pgOwned = false;
  }

  function buildPagination() {
    if (!o.pagination || (pgEl && dots.length === O.length)) return;
    destroyPagination();
    let c = null;
    const pc = o.paginationContainer;
    if (pc) {
      c = pc instanceof Element ? pc : document.querySelector(pc);
      if (!c) console.warn('carousel: pagination container not found');
    }
    if (!c) {
      c = document.createElement('div');
      c.className = 'carousel-pagination';
      sl.parentNode.insertBefore(c, sl.nextSibling);
      pgOwned = true;
    }
    pgEl = c;
    c.textContent = '';
    dots = O.map(function (_, i) {
      const d = document.createElement('span');
      d.className = 'carousel-dot';
      d.dataset.index = i;
      d.setAttribute('role', 'button');
      d.setAttribute('aria-label', 'Slide ' + (i + 1));
      d.tabIndex = 0;
      const go = function () { goTo(i); };
      d.addEventListener('click', go, sig);
      d.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); }
      }, sig);
      c.appendChild(d);
      return d;
    });
    activeDot = -1;
    updateDots(true);
  }

  function updateDots(force) {
    if (!dots.length) return;
    const i = index();
    if (i === activeDot && !force) return;
    activeDot = i;
    dots.forEach(function (d, k) {
      d.classList.toggle('active', k === i);
      d.setAttribute('aria-current', k === i ? 'true' : 'false');
    });
  }

  function capture() {
    if (pristine) return null;
    if (o.snap) return { idx: index() };
    return { f: inf ? (sl.scrollLeft + vw / 2 - ctr[0]) / P : ms ? sl.scrollLeft / ms : 0 };
  }

  function layout() {
    if (!O.length) return;
    if (dragging || animating) { dirty = true; return; }
    dirty = false;
    const snap = ready ? capture() : null;

    if (!sl.clientWidth) { ready = false; syncAuto(); return; }

    if (inf) {
      sl.classList.remove('inscreen');
      if (!N) buildClones(1);
      measure();
      if (!(P >= 1)) { ready = false; syncAuto(); return; } 
      const need = Math.min(24, Math.ceil(vw / P) + 1);
      if (need > N) { buildClones(need); measure(); }
    } else {
      sl.classList.toggle('inscreen', sl.scrollWidth <= sl.clientWidth + 1);
      measure();
    }

    if (pristine || !snap) setScroll(inf ? ctr[0] - vw / 2 : 0);
    else if (snap.idx !== undefined) setScroll(targetOf(snap.idx));
    else setScroll(inf ? ctr[0] + snap.f * P - vw / 2 : snap.f * ms);

    ready = true;
    buildPagination();
    updateDots(true);
    cur = lastSet;
    syncAuto();
  }

  function scheduleLayout() {
    if (rafLayout) return;
    rafLayout = requestAnimationFrame(function () { rafLayout = 0; layout(); });
  }

  const spd = (function (v) {
    if (typeof v === 'string') {
      const f = parseFloat(v);
      if (isNaN(f)) return { px: 0, pct: 0 };
      return /%\s*$/.test(v) ? { px: 0, pct: f } : { px: f, pct: 0 };
    }
    return { px: +v || 0, pct: 0 };
  })(o.autoSpeed);
  const speedPx = function () { return spd.pct ? (vw * spd.pct) / 100 : spd.px; };
  let autoDir = (spd.pct || spd.px) >= 0 ? 1 : -1;
  const pauses = new Set(); // hover, drag, offscreen, hidden, focus, user
  let running = false;
  let autoRaf = 0;
  let autoTimer = 0;
  let cur = 0;

  function stopAuto() {
    cancelAnimationFrame(autoRaf);
    autoRaf = 0;
    clearTimeout(autoTimer);
    autoTimer = 0;
  }

  function startAuto() {
    pristine = false;
    if (o.snap) {
      const interval = function () {
        const n = O.length;
        const avg = inf ? P / n : n > 1 ? (ctr[n - 1] - ctr[0]) / (n - 1) : vw;
        return Math.max(100, (avg / Math.abs(speedPx())) * 1000);
      };
      const loop = function () {
        if (!running) return;
        const n = O.length;
        let i = index() + autoDir;
        if (!inf) {
          if (i < 0) { i = 0; autoDir = 1; }
          else if (i >= n) { i = n - 1; autoDir = -1; }
        }
        goTo(i);
        autoTimer = setTimeout(loop, interval());
      };
      autoTimer = setTimeout(loop, interval());
    } else {
      cur = sl.scrollLeft;
      let last = 0;
      const step = function (now) {
        if (!running) return;
        if (last) {
          const dt = Math.min(100, now - last);
          cur += (autoDir * Math.abs(speedPx()) * dt) / 1000;
          if (inf) cur = wrap(cur);
          else if (cur < 0) { cur = -cur; autoDir = 1; }
          else if (cur > ms) { cur = ms - (cur - ms); autoDir = -1; }
          setScroll(cur, true);
        }
        last = now;
        autoRaf = requestAnimationFrame(step);
      };
      autoRaf = requestAnimationFrame(step);
    }
  }

  function syncAuto() {
    const want = ready && speedPx() !== 0 && pauses.size === 0;
    if (want === running) return;
    running = want;
    if (want) startAuto();
    else stopAuto();
  }

  function pause(reason, on) {
    if (on) pauses.add(reason);
    else pauses.delete(reason);
    syncAuto();
  }

  sl.addEventListener('pointerdown', function (e) {
    if (!ready || (e.pointerType === 'mouse' && e.button !== 0)) return;
    stopAnim();
    pristine = false;
    drag = { id: e.pointerId, x0: e.clientX, base: sl.scrollLeft, idx: index(), raw: 0, moved: false };
    dragging = true;
    pause('drag', true);
  }, sig);

  sl.addEventListener('pointermove', function (e) {
    if (!drag || e.pointerId !== drag.id) return;
    const raw = drag.x0 - e.clientX;
    drag.raw = raw;
    if (!drag.moved) {
      if (Math.abs(raw) <= 3) return;
      drag.moved = true;
      try { sl.setPointerCapture(e.pointerId); } catch (_) { /* ok */ }
      setStyle('userSelect', 'none');
      setStyle('webkitUserSelect', 'none');
    }
    let ap = raw;
    if (o.snap) {
      const os = stepAt(drag.idx);
      const ar = Math.abs(raw);
      if (ar > os) ap = (raw >= 0 ? 1 : -1) * (os + os * 0.5 * (1 - Math.exp(-(ar - os) / (os * 0.5))));
    }
    const t = drag.base + ap;
    const w = wrap(t);
    drag.base += w - t; 
    setScroll(w, true);
    updateDots();
  }, sig);

  function endDrag(e) {
    if (!drag || (e && e.pointerId !== drag.id)) return;
    const d = drag;
    drag = null;
    dragging = false;
    try { sl.releasePointerCapture(d.id); } catch (_) { /* ok */ }
    if ('userSelect' in prevStyle) { sl.style.userSelect = prevStyle.userSelect; delete prevStyle.userSelect; }
    if ('webkitUserSelect' in prevStyle) { sl.style.webkitUserSelect = prevStyle.webkitUserSelect; delete prevStyle.webkitUserSelect; }
    if (d.moved) {
      suppressClick = true;
      setTimeout(function () { suppressClick = false; }, 100);
    }
    if (o.snap) {
      const dir = d.moved ? (d.raw > 5 ? 1 : d.raw < -5 ? -1 : 0) : 0;
      goTo(d.moved ? d.idx + dir : index());
    }
    setTimeout(function () { pause('drag', false); }, 50);
    if (dirty && !animating) layout();
  }
  sl.addEventListener('pointerup', endDrag, sig);
  sl.addEventListener('pointercancel', endDrag, sig); 

  sl.addEventListener('click', function (e) {
    if (suppressClick) { e.preventDefault(); e.stopPropagation(); suppressClick = false; }
  }, { signal: ac.signal, capture: true });

  sl.addEventListener('dragstart', function (e) { e.preventDefault(); }, sig);

  sl.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') pause('hover', true); }, sig);
  sl.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') pause('hover', false); }, sig);

  function settle() {
    if (dragging || animating || !ready) return;
    goTo(index());
  }
  sl.addEventListener('scroll', function () {
    if (!ready) return;
    const s = sl.scrollLeft;
    if (Math.abs(s - lastSet) > 1.5) pristine = false;
    if (!dragging && !animating && inf) {
      const w = wrap(s);
      if (Math.abs(w - s) > 0.5) setScroll(w, true);
    }
    updateDots();
    if (o.snap && !dragging && !animating && !pristine) {
      clearTimeout(settleT);
      settleT = setTimeout(settle, 140);
    }
  }, sig);

   sl.addEventListener('keydown', function (e) {
    if (e.target !== sl) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); api.next(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); api.prev(); }
  }, sig);
  sl.addEventListener('focusin', function (e) {
    try { if (e.target.matches(':focus-visible')) pause('focus', true); } catch (_) {  }
  }, sig);
  sl.addEventListener('focusout', function () { pause('focus', false); }, sig);

  document.addEventListener('visibilitychange', function () { pause('hidden', document.hidden); }, sig);

  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(scheduleLayout) : null;
  if (!ro) {
    window.addEventListener('resize', scheduleLayout, sig);
    sl.addEventListener('load', scheduleLayout, { signal: ac.signal, capture: true }); 
  }
  const io =
    typeof IntersectionObserver === 'function'
      ? new IntersectionObserver(function (es) {
          pause('offscreen', !es[es.length - 1].isIntersecting);
        })
      : null;

  function destroy() {
    ac.abort();
    stopAnim();
    stopAuto();
    running = false;
    clearTimeout(settleT);
    cancelAnimationFrame(rafLayout);
    if (ro) ro.disconnect();
    if (io) io.disconnect();
    destroyPagination();
    clearClones();
    O.forEach(function (el) { el.removeAttribute('data-original'); });
    Object.keys(prevStyle).forEach(function (k) { sl.style[k] = prevStyle[k]; });
    if (addedTabindex) sl.removeAttribute('tabindex');
    sl.classList.remove('inscreen');
    carouselData.delete(sl);
  }

  const api = {
    el: sl,
    next: function () { goTo(index() + 1); },
    prev: function () { goTo(index() - 1); },
    goTo: goTo,
    index: index,
    play: function () { pause('user', false); },
    pause: function () { pause('user', true); },
    refresh: function () { layout(); },
    destroy: destroy,
  };

  /* ---------- старт ---------- */
  O = Array.from(sl.children);
  if (!O.length) return api;
  O.forEach(function (el) { el.setAttribute('data-original', 'true'); });
  setStyle('touchAction', 'pan-y');
  setStyle('overscrollBehaviorX', 'contain');
  setStyle('scrollBehavior', 'auto');
  setStyle('overflowAnchor', 'none');
  let addedTabindex = false;
  if (!sl.hasAttribute('tabindex')) { sl.tabIndex = 0; addedTabindex = true; }

  O.forEach(function (el) { if (ro) ro.observe(el); });
  if (ro) ro.observe(sl);
  if (io) io.observe(sl);
  layout();
  return api;
}
