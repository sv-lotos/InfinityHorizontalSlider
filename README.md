# Vanilla JS Infinite Carousel with control/steps/inertia/autoscroll

[demo](https://codepen.io/editor/sv-lotos/pen/01a21f22-b791-7047-abb4-33c323936e26)

A dependency-free horizontal JavaScript carousel with optional infinite looping, pagination, snap-to-slide navigation, automatic movement, touch and mouse dragging, and inertial scrolling.

The carousel is written in vanilla JavaScript and does not require jQuery or any third-party library.

## Features

- Finite and infinite horizontal scrolling.
- Infinite looping built from slide clones, with the clone count adjusted to the viewport and limited by `maxClones`.
- Slides can have different widths; the active slide is determined by its center.
- Optional pagination indicators with active-state and keyboard handling.
- Optional snap mode that settles navigation on slide centers.
- Automatic movement specified in pixels per second or as a percentage of the carousel viewport per second.
- Mouse and pen dragging through Pointer Events, plus dedicated Touch Events handling for touch screens, including iOS Safari.
- Optional inertial scrolling after a drag.
- Keyboard navigation with the left and right arrow keys when the carousel itself has focus.
- Automatic pause while hovered, focused, dragged, off-screen, or while the document is hidden.
- `ResizeObserver` and `IntersectionObserver` support when available, with a window-resize fallback for layout updates.
- `refresh()` for DOM changes and `destroy()` for cleanup and restoration of the original state.
- No dependency on jQuery or other external packages.

## Files

- `js.js` — the carousel engine.
- `js.min.js` — minified version.
- `init-all-infinite-carousels.js` — optional class-based initializer.

## Quick start

Load the engine before the initializer. Use regular script tags; the files are not ES modules.

```html
<div class="gallery infinity-loop-slider pagination snap autoSpeed-25">
    <article class="slide">Slide 1</article>
    <article class="slide">Slide 2</article>
    <article class="slide">Slide 3</article>
</div>

<script src="js.js"></script>
<script src="init-all-infinite-carousels.js"></script>
<script>
    if (document.readyState === 'loading')
    {
        document.addEventListener('DOMContentLoaded', initAllInfiniteCarousels);
    }
    else
    {
        initAllInfiniteCarousels();
    }
</script>
```

The initializer scans for `.infinity-slider` and `.infinity-loop-slider` elements and reads its settings from CSS classes.

## Required layout CSS

The carousel engine controls scrolling and navigation, but the page stylesheet must lay out the slides horizontally. A basic flexbox setup looks like this:

```css
.infinity-slider,
.infinity-loop-slider
{
    display: flex;
    flex-flow: row nowrap;
    overflow-x: auto;
    overflow-y: hidden;
}

.infinity-slider > *,
.infinity-loop-slider > *
{
    flex: 0 0 auto;
}
```

Slide widths, gaps, backgrounds, borders, and responsive sizing are intentionally left to the project stylesheet.

## Class-based initializer

`init-all-infinite-carousels.js` provides `initAllInfiniteCarousels()`.

| Class | Effect |
|---|---|
| `infinity-slider` | Initializes a finite carousel. |
| `infinity-loop-slider` | Initializes an infinite carousel. |
| `pagination` | Creates pagination indicators. |
| `snap` | Enables slide snapping. In this initializer, inertia is disabled when `snap` is present. |
| `add-controls-button` | Creates controls button. |
| `autoSpeed-2` | Automatic movement at 2 pixels per second. |
| `autoSpeed-0.5` | Automatic movement at 0.5 pixels per second. |
| `autoSpeed--2` | Automatic movement in the reverse direction at 2 pixels per second. |
| `autoSpeed-15%` | Automatic movement at 15% of the carousel viewport width per second. |
| `autoSpeed--15%` | Same percentage speed in the reverse direction. |

If more than one `autoSpeed-*` class is present, the last matching class in the element's class list is used. Without an `autoSpeed-*` class, automatic movement is disabled.

The class-based initializer configures `infinite`, `pagination`, `snap`, `inertia`, and `autoSpeed`. Use the options object described below for advanced settings such as `paginationContainer`, `animDuration`, or `maxClones`.

Calling `initAllInfiniteCarousels()` again is safe: the carousel engine destroys an existing instance on a matched element before creating its replacement.

## Manual initialization

For full control, initialize a carousel directly:

```javascript
const carousel = initInfiniteCarousel('.my-carousel', {
    infinite: true,
    autoSpeed: '12%',
    pagination: true,
    paginationContainer: null,
    snap: false,
    animDuration: 400,
    inertia: 0.95,
    maxClones: 24
});
```

`initInfiniteCarousel()` accepts:

- A DOM element.
- A CSS selector.
- A NodeList or another array-like collection of elements.

When exactly one element is matched, the function returns one carousel instance. When zero or multiple elements are matched, it returns an array.

### Options

| Option | Type | Default | Description |
|---|---|---:|---|
| `infinite` | Boolean | `true` | Enables looping. Set to `false` for a finite carousel. |
| `autoSpeed` | Number or string | `0` | Automatic speed in pixels per second. A string ending in `%` uses a percentage of the viewport width per second. Negative values reverse the direction. `0` disables automatic movement. |
| `pagination` | Boolean | `false` | Creates one indicator for each original slide. |
| `paginationContainer` | Element or selector | `null` | External element for pagination. If omitted, a `.carousel-pagination` element is inserted after the carousel. The external container must be outside the carousel. |
| `snap` | Boolean | `false` | Settles navigation on slide centers and uses slide-by-slide navigation. |
| `animDuration` | Number | `400` | Navigation animation duration in milliseconds. Set to `0` for immediate navigation. |
| `inertia` | Boolean or number | `false` | Enables inertial movement after dragging. `true` uses a decay factor of `0.95`; a number from `0` to below `1` sets the factor directly. Higher values coast longer. |
| `maxClones` | Number | `24` | Maximum number of full clone sets created on each side in infinite mode. The value is limited to the range 1–100. |

### Legacy call forms

The earlier positional forms are retained:

```javascript
initInfiniteCarousel('.carousel');
initInfiniteCarousel('.carousel', true, 2);
initInfiniteCarousel('.carousel', false, 0);
initInfiniteCarousel('.carousel', 2);
initInfiniteCarousel('.carousel', { infinite: true, pagination: true });
```

The options-object form is recommended for new code.

## Instance API

The instance returned by `initInfiniteCarousel()` exposes:

| Method | Description |
|---|---|
| `next()` | Moves to the next slide. |
| `prev()` | Moves to the previous slide. |
| `goTo(index, duration?)` | Moves to a slide by its zero-based index. The optional duration is in milliseconds. |
| `index()` | Returns the zero-based index of the slide closest to the carousel center. |
| `play()` | Removes the explicit user pause. Other automatic pause conditions, such as hover or an off-screen carousel, still apply. |
| `pause()` | Pauses automatic movement until `play()` is called. |
| `refresh()` | Re-measures the carousel and detects added, removed, or reordered direct-child slides. Call it after changing the slide DOM. |
| `destroy()` | Stops animations and observers, removes generated clones and listeners, and restores the original styles, attributes, classes, and external pagination content. |

Example:

```javascript
const gallery = initInfiniteCarousel('.gallery', { infinite: true, pagination: true });

gallery.next();
gallery.goTo(2, 500);

// After adding, removing, or reordering direct-child slides:
gallery.refresh();

// When the carousel is no longer needed:
gallery.destroy();
```

## Pagination styling

The engine creates a `.carousel-pagination` container when no external container is supplied. Each indicator has the `.carousel-dot` class, and the active indicator also has `.active`.

The engine does not impose a visual theme. Style these classes in your own CSS:

```css
.carousel-pagination
{
    display: flex;
    justify-content: center;
    gap: 8px;
}

.carousel-dot
{
    display: block;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: #bbb;
    cursor: pointer;
}

.carousel-dot.active
{
    background: #222;
}
```

Indicators support mouse/touch clicks and Enter/Space keyboard activation. The active indicator receives `aria-current="true"`.

## CSS custom property

The engine sets `--slides-count` on the carousel and, when pagination is enabled, on its pagination container. The value is the number of original slides, excluding generated clones. The original inline custom-property value and priority are restored by `destroy()`.

## Input and scrolling behavior

- Touch input is handled with Touch Events. Horizontal gestures are captured by the carousel after the direction is identified; vertical gestures are left to normal page scrolling.
- Mouse and pen input use Pointer Events when available. A mouse-event fallback is used when Pointer Events are unavailable.
- For a finite carousel with `snap: false` and `autoSpeed: 0`, native horizontal scrolling is preserved when the container has `overflow-x: auto` or `overflow-x: scroll`.
- When `snap` is enabled, the carousel settles on the nearest slide after scrolling.
- ArrowLeft and ArrowRight navigate slides when the carousel element itself has focus.

## Browser support and limitations

The source uses ES2015+ JavaScript features, including `const`, `let`, `WeakMap`, `Map`, `Set`, and `Array.from`. It is intended for modern browsers. `ResizeObserver` and `IntersectionObserver` are optional; a window-resize fallback is used when `ResizeObserver` is unavailable.

The current implementation assumes a left-to-right horizontal scrolling coordinate system. RTL `scrollLeft` normalization is not included. Internet Explorer is not supported without substantial transpilation and polyfills.

## Notes

- The carousel operates on the slider's direct child elements. Nested elements inside a slide are treated as part of that slide.
- Call `refresh()` after changing the direct-child slide list.
- The engine creates clones for infinite mode. Clone IDs and supported ID references are remapped; cloned form controls have their `name` attributes removed, and cloned focusable elements are removed from the tab order.
- The generated pagination indicators are intentionally unstyled. Add your own CSS to match the project design.
