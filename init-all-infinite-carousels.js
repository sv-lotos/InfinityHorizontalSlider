var infinityCarouselGeneratedControls = new WeakMap();

function initAllInfiniteCarousels()
{
	function removeGeneratedControls(slider)
	{
		var container = infinityCarouselGeneratedControls.get(slider);

		if (container && container.parentNode)
		{
			container.parentNode.removeChild(container);
		}

		infinityCarouselGeneratedControls.delete(slider);
	}

	function findExternalControl(root, slider, selector)
	{
		var controls = root.querySelectorAll(selector);

		for (var i = 0; i < controls.length; i++)
		{
			if (!slider.contains(controls[i]) && !controls[i].closest('[data-infinity-generated-controls]'))
			{
				return controls[i];
			}
		}

		return null;
	}

	function findControls(slider)
	{
		var root = slider.parentElement;

		while (root && root !== document.body && root !== document.documentElement)
		{
			var isScope = root.classList && root.classList.contains('infinity-carousel');
			var sliders = root.querySelectorAll('.infinity-slider, .infinity-loop-slider');

			if (sliders.length === 1 && sliders[0] === slider)
			{
				var prevButton = findExternalControl(root, slider, '.infinity-slider-prev');
				var nextButton = findExternalControl(root, slider, '.infinity-slider-next');

				if (prevButton || nextButton || isScope)
				{
					return {
						prevButton: prevButton,
						nextButton: nextButton
					};
				}
			}
			else if (isScope)
			{
				console.warn('carousel: .infinity-carousel must contain exactly one carousel track');
				return {
					prevButton: null,
					nextButton: null
				};
			}

			if (isScope)
			{
				break;
			}

			root = root.parentElement;
		}

		return {
			prevButton: null,
			nextButton: null
		};
	}

	function createButton(className, label, symbol, slider)
	{
		var button = document.createElement('button');

		button.type = 'button';
		button.className = className;
		button.textContent = symbol;
		button.setAttribute('aria-label', label);
		button.setAttribute('title', label);

		if (slider.id)
		{
			button.setAttribute('aria-controls', slider.id);
		}

		return button;
	}

	function createGeneratedControls(slider, controls)
	{
		var parent = slider.parentElement;

		if (!parent)
		{
			console.warn('carousel: cannot create navigation buttons without a parent element');
			return {
				prevButton: controls.prevButton,
				nextButton: controls.nextButton,
				container: null
			};
		}

		if (controls.prevButton && controls.nextButton)
		{
			return {
				prevButton: controls.prevButton,
				nextButton: controls.nextButton,
				container: null
			};
		}

		var container = document.createElement('div');
		container.className = 'infinity-slider-controls';
		container.setAttribute('data-infinity-generated-controls', '');
		container.setAttribute('role', 'group');
		container.setAttribute('aria-label', 'Carousel navigation');

		var prevButton = controls.prevButton;
		var nextButton = controls.nextButton;

		if (!prevButton)
		{
			prevButton = createButton('infinity-slider-prev', 'Previous slide', '←', slider);
			container.appendChild(prevButton);
		}

		if (!nextButton)
		{
			nextButton = createButton('infinity-slider-next', 'Next slide', '→', slider);
			container.appendChild(nextButton);
		}

		parent.insertBefore(container, slider.nextSibling);
		infinityCarouselGeneratedControls.set(slider, container);

		return {
			prevButton: prevButton,
			nextButton: nextButton,
			container: container
		};
	}

	var elements = document.querySelectorAll('.infinity-slider, .infinity-loop-slider');

	for (var i = 0; i < elements.length; i++)
	{
		var element = elements[i];

		removeGeneratedControls(element);

		var classes = element.classList;
		var snap = classes.contains('snap');
		var controls = findControls(element);
		var generatedControls = [];

		if (classes.contains('ADD-CONTROLS-BUTTON'))
		{
			var generated = createGeneratedControls(element, controls);

			controls.prevButton = generated.prevButton;
			controls.nextButton = generated.nextButton;

			if (generated.container)
			{
				generatedControls.push(generated.container);
			}
		}

		var options = {
			infinite: classes.contains('infinity-loop-slider'),
			pagination: classes.contains('pagination'),
			snap: snap,
			inertia: !snap,
			prevButton: controls.prevButton,
			nextButton: controls.nextButton,
			generatedControls: generatedControls
		};

		for (var j = 0; j < classes.length; j++)
		{
			var match = /^autoSpeed-(-?\d+(?:\.\d+)?%?)$/i.exec(classes.item(j));

			if (match)
			{
				options.autoSpeed = match[1].slice(-1) === '%' ? match[1] : parseFloat(match[1]);
			}
		}

		initInfiniteCarousel(element, options);
	}
}
