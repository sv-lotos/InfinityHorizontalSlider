function initAllInfiniteCarousels()
{
	function findExternalControls(root, slider, selector)
	{
		var found = [];
		var controls = root.querySelectorAll(selector);

		for (var i = 0; i < controls.length; i++)
		{
			var control = controls[i];
			var generated = control.closest ? control.closest('[data-infinity-generated-controls]') : null;
			var scope = control.closest ? control.closest('.infinity-carousel') : null;

			if (!slider.contains(control) && !generated && (!scope || scope === root))
			{
				found.push(control);
			}
		}

		return found;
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
				var prevButton = findExternalControls(root, slider, '.infinity-slider-prev');
				var nextButton = findExternalControls(root, slider, '.infinity-slider-next');

				if (prevButton.length || nextButton.length || isScope)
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
					prevButton: [],
					nextButton: []
				};
			}

			if (isScope)
			{
				break;
			}

			root = root.parentElement;
		}

		return {
			prevButton: [],
			nextButton: []
		};
	}

	var elements = document.querySelectorAll('.infinity-slider, .infinity-loop-slider');

	for (var i = 0; i < elements.length; i++)
	{
		var element = elements[i];
		var classes = element.classList;
		var snap = classes.contains('snap');
		var addControlButtons = classes.contains('add-control-buttons');
		var controls = findControls(element);
		var controlButton = false;

		if (addControlButtons || controls.prevButton.length || controls.nextButton.length)
		{
			controlButton = {
				addControlButtons: addControlButtons,
				prevButton: controls.prevButton,
				nextButton: controls.nextButton
			};
		}

		var options = {
			infinite: classes.contains('infinity-loop-slider'),
			pagination: classes.contains('pagination'),
			snap: snap,
			inertia: !snap,
			controlButton: controlButton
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
