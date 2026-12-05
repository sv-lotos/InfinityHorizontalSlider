const carouselData = new WeakMap();
let carouselUid = 0;

function initInfiniteCarousel(sel, a, b)
{
	let opt;

	if (a == null)
	{
		opt = {};
	}
	else if (typeof a === 'boolean')
	{
		opt = { infinite: a, autoSpeed: b || 0 };
	}
	else if (typeof a === 'number')
	{
		opt = b !== undefined ? { infinite: a !== 0, autoSpeed: b || 0 } : { infinite: true, autoSpeed: a };
	}
	else if (typeof a === 'object')
	{
		opt = a;
	}
	else
	{
		opt = {};
	}

	const inertia = (function (value)
	{
		if (value === true)
		{
			return 0.95;
		}

		if (value === false || value == null || value === 0)
		{
			return 0;
		}

		const n = Number(value);

		if (!isFinite(n) || n <= 0)
		{
			return 0;
		}

		return Math.min(0.999, n);
	})(opt.inertia);

	const maxClones = Math.max(1, Math.min(100, Math.floor(Number(opt.maxClones) || 24)));

	const options = {
		infinite: opt.infinite !== false,
		autoSpeed: opt.autoSpeed || 0,
		pagination: !!opt.pagination,
		snap: !!opt.snap,
		paginationContainer: opt.paginationContainer || null,
		animDuration: opt.animDuration !== undefined ? Math.max(0, Number(opt.animDuration) || 0) : 400,
		inertia: inertia,
		maxClones: maxClones,
		controlButton: opt.controlButton === 'auto' ? { addControlButtons: true, prevButton: null, nextButton: null } : (opt.controlButton && typeof opt.controlButton === 'object' ? {
			addControlButtons: opt.controlButton.addControlButtons === true,
			prevButton: opt.controlButton.prevButton || null,
			nextButton: opt.controlButton.nextButton || null
		} : false)
	};

	let nodes;

	if (typeof Element !== 'undefined' && sel instanceof Element)
	{
		nodes = [sel];
	}
	else if (typeof sel === 'string')
	{
		nodes = document.querySelectorAll(sel);
	}
	else
	{
		nodes = sel || [];
	}

	const result = [];

	Array.prototype.forEach.call(nodes, function (el)
	{
		if (!el || el.nodeType !== 1)
		{
			return;
		}

		const prev = carouselData.get(el);

		if (prev)
		{
			prev.destroy();
		}

		const inst = createCarousel(el, options);
		carouselData.set(el, inst);
		result.push(inst);
	});

	return result.length === 1 ? result[0] : result;
}

function createCarousel(sl, o)
{
	const inf = o.infinite;
	const ad = o.animDuration;
	const instanceId = ++carouselUid;
	const pauses = new Set();
	const styleSnapshots = new Map();
	const attrSnapshots = new Map();
	const classSnapshots = new Map();
	const listeners = [];
	const paginationListeners = [];
	const handledControlEvents = new WeakSet();
	const initialInscreen = sl.classList.contains('inscreen');
	let passiveSupported = false;

	try
	{
		const passiveProbe = {};
		const passiveHandler = function () {};

		Object.defineProperty(passiveProbe, 'passive', {
			get: function ()
			{
				passiveSupported = true;
				return false;
			}
		});

		window.addEventListener('carousel-passive-test', passiveHandler, passiveProbe);
		window.removeEventListener('carousel-passive-test', passiveHandler, passiveProbe);
	}
	catch (_) {}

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
	let inertiaFrame = 0;
	let inertiaVelocity = 0;
	let inertiaLast = 0;
	let dragging = false;
	let drag = null;
	let suppressClick = false;
	let clickTimer = 0;
	let rafLayout = 0;
	let rafDots = 0;
	let settleTimer = 0;
	let dragPauseTimer = 0;
	let dots = [];
	let pgEl = null;
	let pgOwned = false;
	let pgOriginalNodes = null;
	let activeDot = -1;
	let addedTabindex = false;
	let nativeScroll = false;
	let pendingLayoutState = null;
	let refreshPending = false;
	let destroyed = false;
	let lastTouchTime = 0;
	let ro = null;
	let io = null;
	let prevControls = [];
	let nextControls = [];
	let generatedControlsContainer = null;

	const spd = (function (value)
	{
		if (typeof value === 'string')
		{
			const n = parseFloat(value);

			if (!isFinite(n))
			{
				return { px: 0, pct: 0 };
			}

			return /%\s*$/.test(value) ? { px: 0, pct: n } : { px: n, pct: 0 };
		}

		const n = Number(value);

		return { px: isFinite(n) ? n : 0, pct: 0 };
	})(o.autoSpeed);

	let autoDir = (spd.pct || spd.px) >= 0 ? 1 : -1;
	let running = false;
	let autoRaf = 0;
	let autoTimer = 0;
	let cur = 0;

	function mod(value, divisor)
	{
		return ((value % divisor) + divisor) % divisor;
	}

	function speedPx()
	{
		return spd.pct ? vw * spd.pct / 100 : spd.px;
	}

	function saveAndSetStyle(el, name, value)
	{
		let saved = styleSnapshots.get(el);

		if (!saved)
		{
			saved = new Map();
			styleSnapshots.set(el, saved);
		}

		if (!saved.has(name))
		{
			saved.set(name, {
				value: el.style.getPropertyValue(name),
				priority: el.style.getPropertyPriority(name)
			});
		}

		if (value === null)
		{
			el.style.removeProperty(name);
		}
		else
		{
			el.style.setProperty(name, String(value));
		}
	}

	function restoreStyle(el, name)
	{
		const saved = styleSnapshots.get(el);

		if (!saved || !saved.has(name))
		{
			return;
		}

		const original = saved.get(name);

		if (original.value)
		{
			el.style.setProperty(name, original.value, original.priority);
		}
		else
		{
			el.style.removeProperty(name);
		}

		saved.delete(name);

		if (!saved.size)
		{
			styleSnapshots.delete(el);
		}
	}

	function restoreStyles()
	{
		styleSnapshots.forEach(function (saved, el)
		{
			saved.forEach(function (original, name)
			{
				if (original.value)
				{
					el.style.setProperty(name, original.value, original.priority);
				}
				else
				{
					el.style.removeProperty(name);
				}
			});
		});

		styleSnapshots.clear();
	}

	function saveAndSetAttribute(el, name, value)
	{
		if (!attrSnapshots.has(el))
		{
			attrSnapshots.set(el, {});
		}

		const saved = attrSnapshots.get(el);

		if (!(name in saved))
		{
			saved[name] = {
				exists: el.hasAttribute(name),
				value: el.getAttribute(name)
			};
		}

		if (value === null)
		{
			el.removeAttribute(name);
		}
		else
		{
			el.setAttribute(name, value);
		}
	}

	function restoreAttributes()
	{
		attrSnapshots.forEach(function (saved, el)
		{
			Object.keys(saved).forEach(function (name)
			{
				if (saved[name].exists)
				{
					el.setAttribute(name, saved[name].value);
				}
				else
				{
					el.removeAttribute(name);
				}
			});
		});

		attrSnapshots.clear();
	}

	function setManagedClass(el, name, enabled)
	{
		if (!el || !el.classList)
		{
			return;
		}

		let saved = classSnapshots.get(el);

		if (!saved)
		{
			saved = {};
			classSnapshots.set(el, saved);
		}

		if (!(name in saved))
		{
			saved[name] = el.classList.contains(name);
		}

		el.classList.toggle(name, !!enabled);
	}

	function restoreClasses()
	{
		classSnapshots.forEach(function (saved, el)
		{
			Object.keys(saved).forEach(function (name)
			{
				el.classList.toggle(name, saved[name]);
			});
		});

		classSnapshots.clear();
	}

	function addListener(target, type, handler, options, bucket)
	{
		let listenerOptions = options || false;

		if (options && typeof options === 'object' && !passiveSupported)
		{
			listenerOptions = !!options.capture;
		}

		const capture = typeof listenerOptions === 'boolean' ? listenerOptions : !!listenerOptions.capture;

		target.addEventListener(type, handler, listenerOptions);
		(bucket || listeners).push({
			target: target,
			type: type,
			handler: handler,
			capture: capture
		});
	}

	function removeListeners(bucket)
	{
		bucket.forEach(function (item)
		{
			item.target.removeEventListener(item.type, item.handler, item.capture);
		});

		bucket.length = 0;
	}

	function remapIds(c, suffix)
	{
		const map = Object.create(null);
		const all = [c].concat(Array.from(c.querySelectorAll('[id]')));

		all.forEach(function (el)
		{
			if (el.id)
			{
				const oldId = el.id;
				const newId = oldId + suffix;

				map[oldId] = newId;
				el.id = newId;
			}
		});

		const references = [
			'for',
			'aria-labelledby',
			'aria-describedby',
			'aria-controls',
			'aria-owns',
			'aria-flowto',
			'aria-details',
			'aria-activedescendant',
			'aria-errormessage',
			'headers',
			'list',
			'form'
		];

		[c].concat(Array.from(c.querySelectorAll('*'))).forEach(function (el)
		{
			references.forEach(function (name)
			{
				const value = el.getAttribute(name);

				if (!value)
				{
					return;
				}

				const updated = value.split(/\s+/).map(function (id)
				{
					return map[id] || id;
				}).join(' ');

				if (updated !== value)
				{
					el.setAttribute(name, updated);
				}
			});

			['href', 'xlink:href'].forEach(function (name)
			{
				const value = el.getAttribute(name);

				if (value && value.charAt(0) === '#' && map[value.slice(1)])
				{
					el.setAttribute(name, '#' + map[value.slice(1)]);
				}
			});

			Array.prototype.slice.call(el.attributes || []).forEach(function (attr)
			{
				if (attr.value && attr.value.indexOf('url(#') !== -1)
				{
					const updated = attr.value.replace(/url\(#([^)]+)\)/g, function (match, id)
					{
						return map[id] ? 'url(#' + map[id] + ')' : match;
					});

					if (updated !== attr.value)
					{
						el.setAttribute(attr.name, updated);
					}
				}
			});
		});
	}

	function cloneSet(tag)
	{
		return O.map(function (el, index)
		{
			const c = el.cloneNode(true);
			const suffix = '__carousel_' + instanceId + '_' + tag + '_' + index;

			c.removeAttribute('data-original');
			c.setAttribute('data-clone', '');
			c.setAttribute('aria-hidden', 'true');
			remapIds(c, suffix);

			if (c.matches('input,select,textarea,button'))
			{
				c.removeAttribute('name');
			}

			c.querySelectorAll('input,select,textarea,button').forEach(function (field)
			{
				field.removeAttribute('name');
			});

			const focusable = 'a,button,input,select,textarea,iframe,object,embed,[tabindex],[contenteditable="true"]';

			if (c.matches(focusable))
			{
				c.tabIndex = -1;
			}

			c.querySelectorAll(focusable).forEach(function (field)
			{
				field.tabIndex = -1;
			});

			clones.push(c);

			return c;
		});
	}

	function clearClones()
	{
		clones.forEach(function (c)
		{
			if (c.parentNode)
			{
				c.parentNode.removeChild(c);
			}
		});

		clones = [];
		rightFirst = null;
		N = 0;
	}

	function buildClones(n)
	{
		clearClones();
		N = n;

		const left = document.createDocumentFragment();
		const right = document.createDocumentFragment();

		for (let i = 0; i < n; i++)
		{
			cloneSet('L' + i).forEach(function (c)
			{
				left.appendChild(c);
			});

			const set = cloneSet('R' + i);

			if (i === 0)
			{
				rightFirst = set[0] || null;
			}

			set.forEach(function (c)
			{
				right.appendChild(c);
			});
		}

		sl.insertBefore(left, O[0]);
		sl.appendChild(right);
	}

	function centerOf(el, base)
	{
		const rect = el.getBoundingClientRect();

		return rect.left + rect.width / 2 - base;
	}

	function measure()
	{
		vw = sl.clientWidth;

		const base = sl.getBoundingClientRect().left + sl.clientLeft - sl.scrollLeft;

		ctr = O.map(function (el)
		{
			return centerOf(el, base);
		});

		P = inf && rightFirst && ctr.length ? centerOf(rightFirst, base) - ctr[0] : 0;
		ms = Math.max(0, sl.scrollWidth - vw);
	}

	function wrap(value)
	{
		if (!inf || !(P > 0))
		{
			return value;
		}

		const low = ctr[0] - vw / 2 - P / 2;

		return low + mod(value - low, P);
	}

	function setScroll(value, noWrap)
	{
		const next = noWrap ? value : wrap(value);

		lastSet = next;
		sl.scrollLeft = next;

		return next;
	}

	function index()
	{
		const n = ctr.length;

		if (!n)
		{
			return 0;
		}

		const center = sl.scrollLeft + vw / 2;
		let best = 0;
		let bestDistance = Infinity;

		for (let i = 0; i < n; i++)
		{
			let distance = center - ctr[i];

			if (inf && P > 0)
			{
				distance = mod(distance + P / 2, P) - P / 2;
			}

			distance = Math.abs(distance);

			if (distance < bestDistance)
			{
				bestDistance = distance;
				best = i;
			}
		}

		return best;
	}

	function targetOf(i)
	{
		if (!inf)
		{
			return Math.max(0, Math.min(ms, ctr[i] - vw / 2));
		}

		const base = ctr[i] - vw / 2;

		return base + Math.round((sl.scrollLeft - base) / P) * P;
	}

	function stepAt(i, direction)
	{
		const n = O.length;

		if (n < 2)
		{
			return vw || 1;
		}

		if (direction < 0)
		{
			if (i > 0)
			{
				return Math.max(1, ctr[i] - ctr[i - 1]);
			}

			return inf ? Math.max(1, ctr[0] + P - ctr[n - 1]) : Math.max(1, ctr[1] - ctr[0]);
		}

		const next = i < n - 1 ? ctr[i + 1] : inf ? ctr[0] + P : 2 * ctr[i] - ctr[i - 1];

		return Math.max(1, next - ctr[i]);
	}

	function scheduleDots()
	{
		if (!dots.length || rafDots || destroyed)
		{
			return;
		}

		rafDots = requestAnimationFrame(function ()
		{
			rafDots = 0;
			updateDots(false);
		});
	}

	function stopAnimation()
	{
		if (animFrame)
		{
			cancelAnimationFrame(animFrame);
		}

		animFrame = 0;
		animating = false;
	}

	function stopAuto()
	{
		if (autoRaf)
		{
			cancelAnimationFrame(autoRaf);
		}

		autoRaf = 0;

		clearTimeout(autoTimer);
		autoTimer = 0;
	}

	function stopInertia(updateAuto)
	{
		if (inertiaFrame)
		{
			cancelAnimationFrame(inertiaFrame);
		}

		inertiaFrame = 0;
		inertiaVelocity = 0;
		inertiaLast = 0;
		pauses.delete('inertia');

		if (updateAuto !== false)
		{
			syncAuto();
		}
	}

	function pause(reason, on)
	{
		if (destroyed)
		{
			return;
		}

		if (on)
		{
			pauses.add(reason);
		}
		else
		{
			pauses.delete(reason);
		}

		syncAuto();
	}

	function animateTo(target, duration, fromAuto)
	{
		stopInertia(false);
		stopAnimation();

		const pauseAnimation = !fromAuto;

		if (pauseAnimation)
		{
			pause('animation', true);
		}

		const from = sl.scrollLeft;
		const delta = target - from;
		const dur = duration === undefined ? ad : Math.max(0, Number(duration) || 0);

		if (!(dur > 0) || Math.abs(delta) < 0.5)
		{
			setScroll(target, false);
			scheduleDots();

			if (pauseAnimation)
			{
				pause('animation', false);
			}

			return;
		}

		animating = true;

		const start = performance.now();

		const tick = function (now)
		{
			const progress = Math.max(0, Math.min(1, (now - start) / dur));
			const eased = 1 - Math.pow(1 - progress, 3);

			setScroll(from + delta * eased, true);
			scheduleDots();

			if (progress < 1)
			{
				animFrame = requestAnimationFrame(tick);
			}
			else
			{
				animFrame = 0;
				animating = false;
				setScroll(target, false);
				scheduleDots();

				if (dirty)
				{
					layout(undefined);
				}

				if (pauseAnimation)
				{
					pause('animation', false);
				}
			}
		};

		animFrame = requestAnimationFrame(tick);
	}

	function goTo(i, duration, fromAuto)
	{
		if (!ready || destroyed || !O.length)
		{
			return;
		}

		pristine = false;

		const n = O.length;

		i = inf ? mod(i, n) : Math.max(0, Math.min(n - 1, i));

		animateTo(targetOf(i), duration, fromAuto);
	}

	function destroyPagination()
	{
		if (!pgEl)
		{
			return;
		}

		removeListeners(paginationListeners);

		if (pgOwned)
		{
			if (pgEl.parentNode)
			{
				pgEl.parentNode.removeChild(pgEl);
			}
		}
		else if (pgOriginalNodes)
		{
			while (pgEl.firstChild)
			{
				pgEl.removeChild(pgEl.firstChild);
			}

			pgOriginalNodes.forEach(function (node)
			{
				pgEl.appendChild(node);
			});
		}

		restoreStyle(pgEl, '--slides-count');
		pgEl = null;
		dots = [];
		pgOwned = false;
		pgOriginalNodes = null;
		activeDot = -1;
	}

	function buildPagination()
	{
		if (!o.pagination || !O.length)
		{
			destroyPagination();
			return;
		}

		if (pgEl && dots.length === O.length)
		{
			return;
		}

		destroyPagination();

		let container = null;
		const pc = o.paginationContainer;

		if (pc)
		{
			try
			{
				container = typeof Element !== 'undefined' && pc instanceof Element ? pc : document.querySelector(pc);
			}
			catch (_)
			{
				container = null;
			}

			if (container === sl || (container && (sl.contains(container) || container.contains(sl))))
			{
				console.warn('carousel: pagination container must be outside the slider');
				container = null;
			}
			else if (!container)
			{
				console.warn('carousel: pagination container not found');
			}
		}

		if (!container)
		{
			if (!sl.parentNode)
			{
				return;
			}

			container = document.createElement('div');
			container.className = 'carousel-pagination';
			sl.parentNode.insertBefore(container, sl.nextSibling);
			pgOwned = true;
		}
		else
		{
			pgOriginalNodes = Array.from(container.childNodes);
		}

		pgEl = container;
		container.textContent = '';

		dots = O.map(function (_, i)
		{
			const dot = document.createElement('span');

			dot.className = 'carousel-dot';
			dot.setAttribute('data-index', String(i));
			dot.setAttribute('role', 'button');
			dot.setAttribute('aria-label', 'Slide ' + (i + 1));
			dot.setAttribute('aria-current', 'false');
			dot.tabIndex = 0;

			container.appendChild(dot);

			return dot;
		});

		addListener(container, 'click', function (e)
		{
			let target = e.target;

			while (target && target !== container)
			{
				if (target.classList && target.classList.contains('carousel-dot'))
				{
					const i = parseInt(target.getAttribute('data-index'), 10);

					if (isFinite(i))
					{
						goTo(i, undefined, false);
					}

					return;
				}

				target = target.parentNode;
			}
		}, false, paginationListeners);

		addListener(container, 'keydown', function (e)
		{
			if (e.key !== 'Enter' && e.key !== ' ')
			{
				return;
			}

			let target = e.target;

			while (target && target !== container)
			{
				if (target.classList && target.classList.contains('carousel-dot'))
				{
					e.preventDefault();

					const i = parseInt(target.getAttribute('data-index'), 10);

					if (isFinite(i))
					{
						goTo(i, undefined, false);
					}

					return;
				}

				target = target.parentNode;
			}
		}, false, paginationListeners);

		activeDot = -1;
		updateSlideCount();
		updateDots(true);
	}

	function updateSlideCount()
	{
		const count = O.length;

		saveAndSetStyle(sl, '--slides-count', count);

		if (pgEl)
		{
			saveAndSetStyle(pgEl, '--slides-count', count);
		}
	}

	function updateDots(force)
	{
		if (!dots.length)
		{
			return;
		}

		const active = index();

		if (active === activeDot && !force)
		{
			return;
		}

		activeDot = active;

		dots.forEach(function (dot, i)
		{
			const isActive = i === active;

			dot.classList.toggle('active', isActive);
			dot.setAttribute('aria-current', isActive ? 'true' : 'false');
		});
	}

	function capture()
	{
		if (pristine)
		{
			return null;
		}

		if (o.snap)
		{
			return { idx: index() };
		}

		return {
			fraction: inf ? (sl.scrollLeft + vw / 2 - ctr[0]) / P : ms ? sl.scrollLeft / ms : 0
		};
	}

	function layout(preserveIndex)
	{
		if (destroyed)
		{
			return;
		}

		if (!O.length)
		{
			ready = false;
			updateControlsVisibility();
			return;
		}

		if (dragging || animating || inertiaFrame)
		{
			dirty = true;
			return;
		}

		const saved = preserveIndex !== undefined ? { idx: preserveIndex } : ready ? capture() : pendingLayoutState;

		dirty = false;
		pauses.add('layout');
		syncAuto();

		if (!sl.clientWidth)
		{
			ready = false;
			updateControlsVisibility();
			pendingLayoutState = saved;
			pauses.delete('layout');
			syncAuto();
			return;
		}

		if (inf)
		{
			sl.classList.remove('inscreen');

			if (!N)
			{
				buildClones(1);
			}

			measure();

			if (!(P >= 1))
			{
				ready = false;
				updateControlsVisibility();
				pendingLayoutState = saved;
				pauses.delete('layout');
				syncAuto();
				return;
			}

			const need = Math.min(o.maxClones, Math.max(1, Math.ceil(vw / P) + 1));

			if (need !== N)
			{
				buildClones(need);
				measure();
			}
		}
		else
		{
			sl.classList.toggle('inscreen', sl.scrollWidth <= sl.clientWidth + 1);
			measure();
		}

		if (pristine || !saved)
		{
			setScroll(inf ? ctr[0] - vw / 2 : 0, true);
		}
		else if (saved.idx !== undefined)
		{
			const i = Math.max(0, Math.min(O.length - 1, saved.idx));
			setScroll(targetOf(i), true);
		}
		else if (inf)
		{
			const fraction = mod(saved.fraction + 0.5, 1) - 0.5;
			setScroll(ctr[0] + fraction * P - vw / 2, true);
		}
		else
		{
			setScroll(saved.fraction * ms, true);
		}

		ready = true;
		pendingLayoutState = null;
		updateControlsVisibility();
		buildPagination();
		updateSlideCount();
		updateDots(true);
		cur = lastSet;

		pauses.delete('layout');
		syncAuto();
	}

	function scheduleLayout()
	{
		if (rafLayout || destroyed)
		{
			return;
		}

		rafLayout = requestAnimationFrame(function ()
		{
			rafLayout = 0;
			layout(undefined);
		});
	}

	function bounce(value, max)
	{
		if (!(max > 0))
		{
			return { position: 0, direction: 0 };
		}

		const phase = mod(value, max * 2);

		if (phase < max)
		{
			return { position: phase, direction: 1 };
		}

		return { position: max * 2 - phase, direction: -1 };
	}

	function startAuto()
	{
		if (o.snap)
		{
			const interval = function ()
			{
				const i = index();
				const distance = stepAt(i, autoDir);
				const travel = distance / Math.abs(speedPx()) * 1000;

				return Math.min(2147480000, Math.max(100, ad + 50, travel));
			};

			const loop = function ()
			{
				if (!running || destroyed)
				{
					return;
				}

				const n = O.length;
				const current = index();
				let next = current + autoDir;

				if (!inf)
				{
					if (next >= n)
					{
						autoDir = -1;
						next = Math.max(0, n - 2);
					}
					else if (next < 0)
					{
						autoDir = 1;
						next = Math.min(n - 1, 1);
					}
				}

				goTo(next, undefined, true);

				if (running)
				{
					autoTimer = setTimeout(loop, interval());
				}
			};

			autoTimer = setTimeout(loop, interval());
		}
		else
		{
			cur = sl.scrollLeft;

			let last = 0;

			const step = function (now)
			{
				if (!running || destroyed)
				{
					return;
				}

				if (last)
				{
					const dt = Math.min(100, now - last);
					const movement = autoDir * Math.abs(speedPx()) * dt / 1000;
					cur += movement;

					if (inf)
					{
						cur = wrap(cur);
					}
					else
					{
							const reflected = bounce(cur, ms);
					cur = reflected.position;
					autoDir = (movement >= 0 ? 1 : -1) * reflected.direction;
					}

					setScroll(cur, true);
					scheduleDots();
				}

				last = now;
				autoRaf = requestAnimationFrame(step);
			};

			autoRaf = requestAnimationFrame(step);
		}
	}

	function syncAuto()
	{
		const want = ready && O.length > 1 && (inf || ms > 0) && speedPx() !== 0 && pauses.size === 0 && !destroyed;

		if (want === running)
		{
			return;
		}

		running = want;

		if (want)
		{
			startAuto();
		}
		else
		{
			stopAuto();
		}
	}

	function startInertia(velocity)
	{
		stopInertia(false);

		if (!o.inertia || !isFinite(velocity) || Math.abs(velocity) < 0.05)
		{
			return;
		}

		if (!inf && ((velocity < 0 && sl.scrollLeft <= 0.5) || (velocity > 0 && sl.scrollLeft >= ms - 0.5)))
		{
			return;
		}

		inertiaVelocity = velocity;
		inertiaLast = 0;
		pause('inertia', true);

		const tick = function (now)
		{
			if (!inertiaLast)
			{
				inertiaLast = now;
				inertiaFrame = requestAnimationFrame(tick);
				return;
			}

			const dt = Math.min(100, now - inertiaLast);
			inertiaLast = now;

			let next = sl.scrollLeft + inertiaVelocity * dt;
			let stopped = false;

			if (!inf)
			{
				if (next < 0)
				{
					next = 0;
					stopped = true;
				}
				else if (next > ms)
				{
					next = ms;
					stopped = true;
				}
			}

			setScroll(next, false);
			scheduleDots();

			inertiaVelocity *= Math.pow(o.inertia, dt / 16.67);

			if (stopped || Math.abs(inertiaVelocity) < 0.02)
			{
				if (dirty)
				{
					stopInertia(false);
					layout(undefined);
				}
				else
				{
					stopInertia(true);
				}

				return;
			}

			inertiaFrame = requestAnimationFrame(tick);
		};

		inertiaFrame = requestAnimationFrame(tick);
	}

	function endDrag(e)
	{
		if (destroyed || !drag || (e && e.pointerId !== drag.id))
		{
			return;
		}

		const current = drag;
		drag = null;
		dragging = false;

		try
		{
			if (sl.releasePointerCapture)
			{
				sl.releasePointerCapture(current.id);
			}
		}
		catch (_) {}

		restoreStyle(sl, 'user-select');
		restoreStyle(sl, '-webkit-user-select');

		if (current.moved)
		{
			suppressClick = true;
			clearTimeout(clickTimer);
			clickTimer = setTimeout(function ()
			{
				suppressClick = false;
				clickTimer = 0;
			}, 350);
		}

		if (refreshPending)
		{
			refreshPending = false;
			clearTimeout(dragPauseTimer);
			dragPauseTimer = 0;
			pauses.delete('drag');
			refresh();
			return;
		}

		if (o.snap)
		{
			const direction = current.moved ? current.raw > 5 ? 1 : current.raw < -5 ? -1 : 0 : 0;

			goTo(current.moved ? current.idx + direction : index(), undefined, false);
		}
		else if (current.moved && current.samples && current.samples.length >= 2 && (!e || e.type !== 'pointercancel'))
		{
			const now = performance.now();
			const lastSample = current.samples[current.samples.length - 1].t;

			if (now - lastSample < 100)
			{
				while (current.samples.length > 2 && now - current.samples[0].t > 120)
				{
					current.samples.shift();
				}

				if (current.samples.length >= 2)
				{
					const first = current.samples[0];
					const last = current.samples[current.samples.length - 1];
					const elapsed = last.t - first.t;

					if (elapsed > 0 && elapsed < 200)
					{
						startInertia((first.x - last.x) / elapsed);
					}
				}
			}
		}

		clearTimeout(dragPauseTimer);
		dragPauseTimer = setTimeout(function ()
		{
			dragPauseTimer = 0;
			pause('drag', false);
		}, 50);

		if (dirty && !animating && !inertiaFrame)
		{
			layout(undefined);
		}
	}

	function refresh()
	{
		if (destroyed)
		{
			return;
		}

		if (dragging)
		{
			refreshPending = true;
			return;
		}

		const currentElement = O.length ? O[index()] : null;
		const oldIndex = O.length ? index() : 0;
		const nextSlides = Array.from(sl.children).filter(function (el)
		{
			return !el.hasAttribute('data-clone');
		});

		let changed = nextSlides.length !== O.length;

		if (!changed)
		{
			for (let i = 0; i < nextSlides.length; i++)
			{
				if (nextSlides[i] !== O[i])
				{
					changed = true;
					break;
				}
			}
		}

		if (!changed)
		{
			layout(undefined);
			return;
		}

		stopAnimation();
		stopInertia(false);
		pauses.delete('animation');
		clearClones();

		O.forEach(function (el)
		{
			if (ro)
			{
				ro.unobserve(el);
			}
		});

		O = nextSlides;

		O.forEach(function (el)
		{
			saveAndSetAttribute(el, 'data-original', 'true');

			if (ro)
			{
				ro.observe(el);
			}
		});

		let nextIndex = currentElement ? O.indexOf(currentElement) : -1;

		if (nextIndex < 0 && O.length)
		{
			nextIndex = Math.min(oldIndex, O.length - 1);
		}

		if (!O.length)
		{
			ready = false;
			updateControlsVisibility();
			destroyPagination();
			updateSlideCount();
			pauses.delete('layout');
			syncAuto();
			return;
		}

		pristine = false;
		layout(nextIndex < 0 ? 0 : nextIndex);
	}

	function createControlButton(className, label, symbol)
	{
		const button = document.createElement('button');

		button.type = 'button';
		button.className = className;
		button.textContent = symbol;
		button.setAttribute('aria-label', label);
		button.setAttribute('title', label);

		if (sl.id)
		{
			button.setAttribute('aria-controls', sl.id);
		}

		return button;
	}

	function isExternalControl(button)
	{
		return !!(button && button.nodeType === 1 && button.addEventListener && button.classList && button !== sl && !sl.contains(button));
	}

	function normalizeControls(value)
	{
		let elements = [];

		if (!value)
		{
			return elements;
		}

		if (typeof value === 'string')
		{
			try
			{
				elements = Array.from(document.querySelectorAll(value));
			}
			catch (error)
			{
				console.warn('carousel: invalid control selector:', value, error);
			}
		}
		else if (value.nodeType === 1)
		{
			elements = [value];
		}
		else
		{
			try
			{
				elements = Array.from(value);
			}
			catch (_) {}
		}

		const unique = [];
		const seen = new Set();

		elements.forEach(function (el)
		{
			if (!isExternalControl(el) || seen.has(el))
			{
				return;
			}

			if (generatedControlsContainer && generatedControlsContainer.contains(el))
			{
				return;
			}

			seen.add(el);
			unique.push(el);
		});

		return unique;
	}

	function setupControls()
	{
		const config = o.controlButton;

		if (!config)
		{
			return;
		}

		if (config.addControlButtons)
		{
			if (!sl.parentNode)
			{
				console.warn('carousel: cannot create navigation buttons without a parent element');
			}
			else
			{
				generatedControlsContainer = document.createElement('div');
				generatedControlsContainer.className = 'infinity-slider-controls';
				generatedControlsContainer.setAttribute('data-infinity-generated-controls', '');
				generatedControlsContainer.setAttribute('role', 'group');
				generatedControlsContainer.setAttribute('aria-label', 'Carousel navigation');

				const previous = createControlButton('infinity-slider-prev', 'Previous slide', '←');
				const next = createControlButton('infinity-slider-next', 'Next slide', '→');

				generatedControlsContainer.appendChild(previous);
				generatedControlsContainer.appendChild(next);
				sl.parentNode.insertBefore(generatedControlsContainer, sl.nextSibling);

				prevControls.push(previous);
				nextControls.push(next);
			}
		}

		const customPrevious = normalizeControls(config.prevButton);
		const customNext = normalizeControls(config.nextButton);
		const previousSet = new Set(prevControls);

		customPrevious.forEach(function (el)
		{
			if (!previousSet.has(el))
			{
				previousSet.add(el);
				prevControls.push(el);
			}
		});

		const allPrevious = new Set(prevControls);

		customNext.forEach(function (el)
		{
			if (allPrevious.has(el))
			{
				console.warn('carousel: the same control element cannot be used for both previous and next actions', el);
				return;
			}

			if (nextControls.indexOf(el) === -1)
			{
				nextControls.push(el);
			}
		});

		prevControls.forEach(function (control)
		{
			addListener(control, 'click', function (e)
			{
				if (handledControlEvents.has(e))
				{
					return;
				}

				handledControlEvents.add(e);
				e.preventDefault();
				api.prev();
			}, false, listeners);
		});

		nextControls.forEach(function (control)
		{
			addListener(control, 'click', function (e)
			{
				if (handledControlEvents.has(e))
				{
					return;
				}

				handledControlEvents.add(e);
				e.preventDefault();
				api.next();
			}, false, listeners);
		});

		updateControlsVisibility();
	}

	function setControlHidden(el, hidden)
	{
		if (!el)
		{
			return;
		}

		setManagedClass(el, 'hidden', hidden);

		if (el.hasAttribute('hidden') !== hidden)
		{
			saveAndSetAttribute(el, 'hidden', hidden ? '' : null);
		}
	}

	function updateControlsVisibility()
	{
		const canNavigate = ready && O.length > 1 && (inf ? P >= 1 : ms > 1);
		const hidden = !canNavigate;

		prevControls.forEach(function (control)
		{
			setControlHidden(control, hidden);
		});

		nextControls.forEach(function (control)
		{
			setControlHidden(control, hidden);
		});

		setControlHidden(generatedControlsContainer, hidden);
	}

	function destroy()
	{
		if (destroyed)
		{
			return;
		}

		destroyed = true;
		ready = false;
		running = false;

		stopAnimation();
		stopAuto();
		stopInertia(false);

		clearTimeout(settleTimer);
		clearTimeout(dragPauseTimer);
		clearTimeout(clickTimer);

		if (rafLayout)
		{
			cancelAnimationFrame(rafLayout);
		}

		if (rafDots)
		{
			cancelAnimationFrame(rafDots);
		}

		rafLayout = 0;
		rafDots = 0;

		if (ro)
		{
			ro.disconnect();
		}

		if (io)
		{
			io.disconnect();
		}

		removeListeners(paginationListeners);
		destroyPagination();
		removeListeners(listeners);
		clearClones();

		if (generatedControlsContainer && generatedControlsContainer.parentNode)
		{
			generatedControlsContainer.parentNode.removeChild(generatedControlsContainer);
		}

		restoreAttributes();
		restoreStyles();
		restoreClasses();

		if (drag)
		{
			try
			{
				sl.releasePointerCapture(drag.id);
			}
			catch (_) {}
		}

		drag = null;
		dragging = false;

		if (addedTabindex)
		{
			sl.removeAttribute('tabindex');
		}

		sl.classList.toggle('inscreen', initialInscreen);

		if (carouselData.get(sl) === api)
		{
			carouselData.delete(sl);
		}
	}

	const api = {
		el: sl,
		next: function ()
		{
			goTo(index() + 1, undefined, false);
		},
		prev: function ()
		{
			goTo(index() - 1, undefined, false);
		},
		goTo: goTo,
		index: index,
		play: function ()
		{
			pause('user', false);
		},
		pause: function ()
		{
			pause('user', true);
		},
		refresh: refresh,
		destroy: destroy
	};

	setupControls();

	O = Array.from(sl.children).filter(function (el)
	{
		return !el.hasAttribute('data-clone');
	});

	O.forEach(function (el)
	{
		saveAndSetAttribute(el, 'data-original', 'true');
	});

	if (!sl.hasAttribute('tabindex'))
	{
		sl.tabIndex = 0;
		addedTabindex = true;
	}

	saveAndSetStyle(sl, 'touch-action', 'pan-y');
	saveAndSetStyle(sl, 'overscroll-behavior-x', 'contain');
	saveAndSetStyle(sl, 'scroll-behavior', 'auto');
	saveAndSetStyle(sl, 'overflow-anchor', 'none');

	if (O.length)
	{
		const overflowX = window.getComputedStyle(sl).overflowX;
		nativeScroll = !inf && !o.snap && spd.px === 0 && spd.pct === 0 && (overflowX === 'auto' || overflowX === 'scroll');

		if (nativeScroll)
		{
			saveAndSetStyle(sl, 'touch-action', 'pan-x pan-y');
		}
	}

	ro = typeof ResizeObserver === 'function' ? new ResizeObserver(scheduleLayout) : null;
	io = typeof IntersectionObserver === 'function' ? new IntersectionObserver(function (entries)
	{
		if (entries.length)
		{
			pause('offscreen', !entries[entries.length - 1].isIntersecting);
		}
	}) : null;

	if (!ro)
	{
		addListener(window, 'resize', scheduleLayout, false, listeners);
		addListener(sl, 'load', scheduleLayout, true, listeners);
	}

	function startDrag(e)
	{
		if (!ready || drag || (e.pointerType === 'touch' && !e.isTouchFallback) || (nativeScroll && e.pointerType !== 'mouse') || (e.pointerType === 'mouse' && e.button !== 0) || e.isPrimary === false)
		{
			return;
		}

		clearTimeout(dragPauseTimer);
		dragPauseTimer = 0;
		stopAnimation();
		stopInertia(false);
		pauses.delete('animation');

		pristine = false;

		drag = {
			id: e.pointerId,
			pointerType: e.pointerType || 'mouse',
			x0: e.clientX,
			base: sl.scrollLeft,
			idx: index(),
			raw: 0,
			moved: false,
			threshold: e.pointerType === 'mouse' ? 3 : 10,
			y0: e.clientY || 0,
			axis: e.pointerType === 'touch' ? null : 'x',
			samples: [{ x: e.clientX, t: performance.now() }]
		};

		dragging = true;
		pause('drag', true);
	}

	function moveDrag(e)
	{
		if (!drag || e.pointerId !== drag.id)
		{
			return;
		}

		const raw = drag.x0 - e.clientX;

		drag.raw = raw;
		drag.samples.push({ x: e.clientX, t: performance.now() });

		while (drag.samples.length > 8)
		{
			drag.samples.shift();
		}

		if (!drag.moved)
		{
			if (Math.abs(raw) <= drag.threshold)
			{
				return;
			}

			drag.moved = true;

			try
			{
				if (sl.setPointerCapture)
				{
					sl.setPointerCapture(e.pointerId);
				}
			}
			catch (_) {}

			saveAndSetStyle(sl, 'user-select', 'none');
			saveAndSetStyle(sl, '-webkit-user-select', 'none');
		}

		let applied = raw;

		if (o.snap)
		{
			const step = stepAt(drag.idx, raw >= 0 ? 1 : -1);
			const amount = Math.abs(raw);

			if (amount > step)
			{
				applied = (raw >= 0 ? 1 : -1) * (step + step * 0.5 * (1 - Math.exp(-(amount - step) / (step * 0.5))));
			}
		}

		const target = drag.base + applied;
		const wrapped = wrap(target);

		drag.base += wrapped - target;
		setScroll(wrapped, true);
		scheduleDots();
	}

	function makePointerEvent(event, pointerId, pointerType, type, button)
	{
		return {
			type: type,
			target: event.target,
			pointerId: pointerId,
			pointerType: pointerType,
			isPrimary: true,
			button: button === undefined ? 0 : button,
			clientX: event.clientX,
			preventDefault: function () { event.preventDefault(); },
			stopPropagation: function () { event.stopPropagation(); }
		};
	}

	if (typeof window.PointerEvent === 'function')
	{
		addListener(sl, 'pointerdown', startDrag, false, listeners);
		addListener(sl, 'pointermove', moveDrag, false, listeners);
		addListener(sl, 'pointerup', endDrag, false, listeners);
		addListener(sl, 'pointercancel', endDrag, false, listeners);
		addListener(window, 'pointerup', endDrag, false, listeners);
		addListener(window, 'pointercancel', endDrag, false, listeners);

		addListener(sl, 'pointerenter', function (e)
		{
			if (e.pointerType === 'mouse')
			{
				pause('hover', true);
			}
		}, false, listeners);

		addListener(sl, 'pointerleave', function (e)
		{
			if (e.pointerType === 'mouse')
			{
				pause('hover', false);
			}
		}, false, listeners);
	}
	else
	{
		addListener(sl, 'mousedown', function (e)
		{
			if (performance.now() - lastTouchTime < 700)
			{
				return;
			}

			startDrag(makePointerEvent(e, 1, 'mouse', 'pointerdown', e.button));
		}, false, listeners);

		addListener(window, 'mousemove', function (e)
		{
			if (drag && drag.pointerType === 'mouse')
			{
				moveDrag(makePointerEvent(e, 1, 'mouse', 'pointermove', undefined));
			}
		}, false, listeners);

		addListener(window, 'mouseup', function (e)
		{
			if (drag && drag.pointerType === 'mouse')
			{
				endDrag(makePointerEvent(e, 1, 'mouse', 'pointerup', undefined));
			}
		}, false, listeners);

		addListener(sl, 'mouseenter', function ()
		{
			pause('hover', true);
		}, false, listeners);

		addListener(sl, 'mouseleave', function ()
		{
			pause('hover', false);
		}, false, listeners);
	}

	/* Touch Events обрабатываются отдельно во всех браузерах. Это надёжнее для iOS Safari,
	   где Pointer Events могут получить pointercancel во время горизонтального жеста. */
	addListener(sl, 'touchstart', function (e)
	{
		if (!e.changedTouches || !e.changedTouches.length)
		{
			return;
		}

		const touch = e.changedTouches[0];
		lastTouchTime = performance.now();

		startDrag({
			type: 'pointerdown',
			target: e.target,
			pointerId: touch.identifier + 2,
			pointerType: 'touch',
			isTouchFallback: true,
			isPrimary: true,
			button: 0,
			clientX: touch.clientX,
			clientY: touch.clientY
		});
	}, { passive: true }, listeners);

	addListener(window, 'touchmove', function (e)
	{
		if (!drag || drag.pointerType !== 'touch')
		{
			return;
		}

		for (let i = 0; i < e.changedTouches.length; i++)
		{
			const touch = e.changedTouches[i];

			if (touch.identifier + 2 !== drag.id)
			{
				continue;
			}

			const dx = drag.x0 - touch.clientX;
			const dy = drag.y0 - touch.clientY;

			if (!drag.axis)
			{
				if (Math.max(Math.abs(dx), Math.abs(dy)) <= drag.threshold)
				{
					return;
				}

				if (Math.abs(dy) > Math.abs(dx))
				{
					drag.axis = 'y';
					endDrag({ pointerId: drag.id, type: 'pointercancel' });
					return;
				}

				drag.axis = 'x';
			}

			if (drag.axis === 'x')
			{
				if (e.cancelable)
				{
					e.preventDefault();
				}

				moveDrag({ pointerId: drag.id, clientX: touch.clientX });
			}

			break;
		}
	}, { passive: false }, listeners);

	function endTouch(e, type)
	{
		if (!drag || drag.pointerType !== 'touch')
		{
			return;
		}

		for (let i = 0; i < e.changedTouches.length; i++)
		{
			const touch = e.changedTouches[i];

			if (touch.identifier + 2 === drag.id)
			{
				endDrag({ pointerId: drag.id, type: type });
				break;
			}
		}
	}

	addListener(window, 'touchend', function (e)
	{
		endTouch(e, 'pointerup');
	}, false, listeners);

	addListener(window, 'touchcancel', function (e)
	{
		endTouch(e, 'pointercancel');
	}, false, listeners);

	addListener(sl, 'click', function (e)
	{
		if (suppressClick)
		{
			e.preventDefault();
			e.stopPropagation();
			suppressClick = false;
			clearTimeout(clickTimer);
			clickTimer = 0;
		}
	}, true, listeners);

	addListener(sl, 'dragstart', function (e)
	{
		e.preventDefault();
	}, false, listeners);


	addListener(sl, 'scroll', function ()
	{
		if (!ready)
		{
			return;
		}

		const current = sl.scrollLeft;

		if (Math.abs(current - lastSet) > 1.5)
		{
			pristine = false;
		}

		if (!dragging && !animating && !inertiaFrame && inf)
		{
			const wrapped = wrap(current);

			if (Math.abs(wrapped - current) > 0.5)
			{
				setScroll(wrapped, true);
			}
		}

		scheduleDots();

		if (o.snap && !dragging && !animating && !inertiaFrame && !pristine)
		{
			clearTimeout(settleTimer);
			settleTimer = setTimeout(function ()
			{
				if (!dragging && !animating && !inertiaFrame && ready)
				{
					goTo(index(), undefined, false);
				}
			}, 140);
		}
	}, false, listeners);

	addListener(sl, 'keydown', function (e)
	{
		if (e.target !== sl)
		{
			return;
		}

		if (e.key === 'ArrowRight')
		{
			e.preventDefault();
			api.next();
		}
		else if (e.key === 'ArrowLeft')
		{
			e.preventDefault();
			api.prev();
		}
	}, false, listeners);

	addListener(sl, 'focusin', function (e)
	{
		try
		{
			if (e.target.matches(':focus-visible'))
			{
				pause('focus', true);
			}
		}
		catch (_)
		{
			pause('focus', true);
		}
	}, false, listeners);

	addListener(sl, 'focusout', function (e)
	{
		if (!e.relatedTarget || !sl.contains(e.relatedTarget))
		{
			pause('focus', false);
		}
	}, false, listeners);

	addListener(document, 'visibilitychange', function ()
	{
		pause('hidden', document.hidden);
	}, false, listeners);

	if (ro)
	{
		O.forEach(function (el)
		{
			ro.observe(el);
		});

		ro.observe(sl);
	}

	if (io)
	{
		io.observe(sl);
	}

	if (document.hidden)
	{
		pauses.add('hidden');
	}

	updateSlideCount();
	layout(undefined);

	return api;
}
