function initAllInfiniteCarousels()
{
	var elements = document.querySelectorAll('.infinity-slider, .infinity-loop-slider');

	for (var i = 0; i < elements.length; i++)
	{
		var element = elements[i];
		var classes = element.classList;
		var snap = classes.contains('snap');

		var options = {
			infinite: classes.contains('infinity-loop-slider'),
			pagination: classes.contains('pagination'),
			snap: snap,
			inertia: !snap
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
