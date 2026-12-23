// Looks at the screen the way a careful tester would: can everything be clicked, is all text in view, did every picture load?
export const look = p => p.evaluate(async () => {
	// Judge the screen once everything has come to rest (the candle never does)
	await Promise.allSettled(document.getAnimations().filter(a => a.effect.getTiming().iterations !== Infinity).map(a => a.finished));
	const bad = [];
	const name = e => `"${(e.getAttribute("aria-label") || e.textContent || e.className || e.tagName).trim().replace(/\s+/g, " ").slice(0, 40)}"`;
	const top = [...document.querySelectorAll("[role=dialog], dialog[open]")].at(-1);
	/** The part of an element that is on screen after everything around it has cut it to size. */
	const seen = e => {
		let {left, top: t, right, bottom} = e.getBoundingClientRect();
		for (let q = e.parentElement; q; q = q.parentElement) {
			if (getComputedStyle(q).overflow === "visible") continue;
			const r = q.getBoundingClientRect();
			left = Math.max(left, r.left); t = Math.max(t, r.top); right = Math.min(right, r.right); bottom = Math.min(bottom, r.bottom);
		}
		return {left, top: t, right, bottom, w: right - left, h: bottom - t};
	};
	const scrolls = e => { for (let q = e.parentElement; q; q = q.parentElement) if (/auto|scroll/.test(getComputedStyle(q).overflowY) && q.scrollHeight > q.clientHeight + 1) return true; return false; };
	for (const e of (top ?? document).querySelectorAll("button, input, textarea, summary, a, select")) {
		if (e.disabled || !e.checkVisibility({opacityProperty: true, visibilityProperty: true}) || e.closest(".print")) continue;
		const r = seen(e), full = e.getBoundingClientRect();
		if (r.w < 3 || r.h < full.height * 0.6) { if (!scrolls(e)) bad.push(`${name(e)} is off the screen`); continue; }
		const hits = [.5, .2, .8].flatMap(x => [.5, .2, .8].map(y => document.elementFromPoint(r.left + r.w * x, r.top + r.h * y))).map(x => !!x && (e.contains(x) || x.contains(e) && !!x.closest("label")));
		// Cards lie on top of each other on purpose, so for them any free corner will do. A link may run over two lines
		const loose = e.matches(".slot, .hero") || e.getClientRects().length > 1;
		if (loose ? !hits.some(Boolean) : !hits[0]) { const x = document.elementFromPoint(r.left + r.w / 2, r.top + r.h / 2); bad.push(`${name(e)} is covered by <${x?.tagName.toLowerCase()} class="${x?.className}">`); }
	}
	for (const e of (top ?? document.body).querySelectorAll("*")) {
		if (!e.checkVisibility({opacityProperty: true, visibilityProperty: true}) || e.closest(".print")) continue;
		if (e.tagName === "IMG" && e.complete && !e.naturalWidth) bad.push(`Picture missing: ${e.getAttribute("src")}`);
		const box = e.closest(".words-side"); if (box && e.getBoundingClientRect().height && box.scrollHeight > box.clientHeight + 2) bad.push(`Card too full: ${name(box)}`);
		if (![...e.childNodes].some(c => c.nodeType === 3 && c.data.trim())) continue;
		const s = getComputedStyle(e);
		if (s.webkitLineClamp === "none" && s.overflowX !== "visible" && !/auto|scroll/.test(s.overflowX) && e.scrollWidth > e.clientWidth + 1) bad.push(`Text cut off: ${name(e)}`);
		if (s.overflowY === "hidden" && e.scrollHeight > e.clientHeight + 2 && s.webkitLineClamp === "none") bad.push(`Text cut off below: ${name(e)}`);
		// A shortened line must end in its three dots, so the box has to be exactly as tall as the lines it promises
		if (s.webkitLineClamp !== "none" && e.scrollHeight > e.clientHeight + 2 && Math.round(e.clientHeight / parseFloat(s.lineHeight)) !== Number(s.webkitLineClamp)) bad.push(`Text squeezed without dots: ${name(e)}`);
		const r = e.getBoundingClientRect(), v = seen(e);
		if (r.width > 1 && !scrolls(e) && !e.closest(".slot") && (r.right > innerWidth + 1 || r.left < -1 || r.bottom > innerHeight + 1 || v.w < r.width - 2)) bad.push(`Text out of view: ${name(e)}`);
	}
	return [...new Set(bad)];
});
