// src/chart-core/scales.ts
var e = 8, t = 800, n = 5;
function r(e) {
	switch (e) {
		case "1min": return 60;
		case "5min": return 300;
		case "15min": return 900;
		case "1h": return 3600;
		case "1day": return 86400;
	}
}
function i(e, t) {
	let n = t.rightLogical, r = n - t.visibleBars;
	return e === 0 ? {
		from: r,
		to: n,
		startIdx: 0,
		endIdx: -1
	} : {
		from: r,
		to: n,
		startIdx: Math.max(0, Math.floor(r)),
		endIdx: Math.min(e - 1, Math.ceil(n))
	};
}
function a(e, t, n, r, i) {
	if (n <= 0 || i <= 0) return r;
	let a = i / n;
	return r + (e - t + .5) * a;
}
function o(e, t, n, r, i) {
	if (n <= 0 || i <= 0) return t;
	let a = i / n;
	return t + (e - r) / a - .5;
}
function s(e, t, n, r) {
	let i = t.max - t.min;
	return i <= 0 || r <= 0 ? n + r / 2 : n + r * (1 - (e - t.min) / i);
}
function c(e, t, n, r) {
	let i = t.max - t.min;
	if (i <= 0 || r <= 0) return t.min;
	let a = 1 - (e - n) / r;
	return t.min + a * i;
}
function l(e, t, n, r, i) {
	let a = 1e400, o = -1e400;
	if (t <= n && e.length > 0) {
		let r = Math.max(0, t), i = Math.min(e.length - 1, n);
		for (let t = r; t <= i; t++) {
			let n = e[t];
			n.low < a && (a = n.low), n.high > o && (o = n.high);
		}
	}
	for (let e of r) Number.isFinite(e) && (e < a && (a = e), e > o && (o = e));
	if (!Number.isFinite(a) || !Number.isFinite(o)) return {
		min: 0,
		max: 100
	};
	if (a === o) {
		let e = a === 0 ? 1 : Math.abs(a) * .01;
		a -= e, o += e;
	}
	let s = o - a, c = a - s * .08, l = o + s * .22, u = (c + l) / 2 + i.priceOffset, d = (l - c) / 2 * i.priceScaleFactor;
	return {
		min: u - d,
		max: u + d
	};
}
function u(e, t = 6) {
	if (!Number.isFinite(e) || e <= 0 || t <= 0) return 1;
	let n = e / t, r = 10 ** Math.floor(Math.log10(n)), i = n / r, a = 1;
	return i >= 5 ? a = 5 : i >= 2 ? a = 2 : i >= 1 && (a = 1), a * r;
}
function d(e, t = 6) {
	let n = e.max - e.min;
	if (!Number.isFinite(n) || n <= 0) return [];
	let r = u(n, t), i = Math.ceil(e.min / r) * r, a = [];
	for (let t = i; t <= e.max && (a.push(Number(t.toPrecision(10))), !(a.length > 20)); t += r);
	return a;
}
function f(e, t) {
	if (!Number.isFinite(e)) return "—";
	let n = Math.abs(t === void 0 ? e : t);
	return n < .05 ? e.toFixed(5) : n < 1 || Math.abs(e) < 10 ? e.toFixed(4) : e.toFixed(2);
}
function p(e, t, n, r) {
	let i = Math.max(0, Math.min(1, r)), a = e.rightLogical - e.visibleBars + i * e.visibleBars, o = Math.max(8, Math.min(800, Math.max(t * 3, 200))), s = Math.max(8, Math.min(o, e.visibleBars * n)), c = m(a - i * s + s, t, s);
	return {
		...e,
		visibleBars: s,
		rightLogical: c
	};
}
function m(e, t, n) {
	if (t === 0) return n;
	let r = Math.min(t - 1, Math.max(3, n * .15)), i = t - 1 + n * .75;
	return Math.max(r, Math.min(i, e));
}
function h(e, t, n, r, i = 22) {
	if (e.length === 0 || t > n || i <= 0 || r.max <= r.min) return {
		bins: [],
		vpocPrice: null,
		maxBinVolume: 0
	};
	let a = Math.max(0, t), o = Math.min(e.length - 1, n), s = 1e400, c = -1e400, l = 0;
	for (let t = a; t <= o; t++) {
		let n = e[t];
		n.low < s && (s = n.low), n.high > c && (c = n.high), n.volume > 0 && (l += n.volume);
	}
	if (l <= 0 || !Number.isFinite(s) || c <= s) return {
		bins: [],
		vpocPrice: null,
		maxBinVolume: 0
	};
	let u = (c - s) / i, d = new Float64Array(i);
	for (let t = a; t <= o; t++) {
		let n = e[t];
		if (n.volume <= 0) continue;
		let r = (n.high + n.low + n.close) / 3, a = Math.floor((r - s) / u), o = Math.max(0, Math.min(i - 1, a));
		d[o] += n.volume;
	}
	let f = 0, p = -1;
	for (let e = 0; e < i; e++) d[e] > f && (f = d[e], p = e);
	let m = [];
	for (let e = 0; e < i; e++) {
		let t = s + e * u, n = t + u;
		m.push({
			lowPrice: t,
			highPrice: n,
			midPrice: (t + n) / 2,
			volume: d[e],
			isVpoc: e === p && f > 0
		});
	}
	return {
		bins: m,
		vpocPrice: p >= 0 ? m[p].midPrice : null,
		maxBinVolume: f
	};
}
function g(e, t, n, i) {
	if (e.length < 2 || t >= n) return [];
	let a = r(i), o = a * 1.5, s = [], c = Math.max(1, t), l = Math.min(e.length - 1, n);
	for (let t = c; t <= l; t++) {
		let n = e[t].time - e[t - 1].time;
		if (n > o) {
			let r = Math.max(1, Math.round(n / a) - 1);
			s.push({
				afterIndex: t,
				prevTime: e[t - 1].time,
				nextTime: e[t].time,
				missingBars: r
			});
		}
	}
	return s;
}
function _(e, t, n = 14) {
	if (t < n || e.length <= n) return null;
	let r = Math.max(1, t - n + 1), i = 0, a = 0;
	for (let n = r; n <= t; n++) {
		let t = e[n], r = e[n - 1], o = Math.max(t.high - t.low, Math.abs(t.high - r.close), Math.abs(t.low - r.close));
		Number.isFinite(o) && (i += o, a += 1);
	}
	return a > 0 ? i / a : null;
}
function v(e) {
	let t = Math.max(0, Math.round(e));
	if (t < 3600) return `${Math.round(t / 60)}m`;
	if (t < 86400) {
		let e = Math.floor(t / 3600), n = Math.round(t % 3600 / 60);
		return n > 0 ? `${e}h ${n}m` : `${e}h`;
	}
	let n = Math.floor(t / 86400), r = Math.round(t % 86400 / 3600);
	return r > 0 ? `${n}d ${r}h` : `${n}d`;
}
function y(e, t, n, r, i) {
	if (e.length === 0) return null;
	let a = Math.max(0, Math.min(e.length - 1, Math.min(t, n))), o = Math.max(0, Math.min(e.length - 1, Math.max(t, n))), s = n >= t, c = s ? r : i, l = s ? i : r;
	if (!Number.isFinite(c) || !Number.isFinite(l) || c <= 0) return null;
	let u = l - c, d = u / c * 100, f = o - a + 1, p = Math.max(0, e[o].time - e[a].time), m = _(e, o, 14), h = m && m > 0 ? Math.abs(u) / m : null;
	return {
		startIdx: a,
		endIdx: o,
		startPrice: c,
		endPrice: l,
		deltaPrice: u,
		deltaPct: d,
		barCount: f,
		durationLabel: v(p),
		atrValue: m,
		atrMultiple: h
	};
}
// src/chart-core/renderer.ts
var b = {
	background: "#ffffff",
	grid: "#f4f4f5",
	border: "#e4e4e7",
	text: "#18181b",
	textMuted: "#71717a",
	upColor: "#089981",
	downColor: "#f23645",
	volumeUp: "rgba(8, 153, 129, 0.22)",
	volumeDown: "rgba(242, 54, 69, 0.22)",
	crosshair: "rgba(24, 24, 27, 0.35)",
	crosshairLabelBg: "#18181b",
	crosshairLabelText: "#ffffff",
	vpocColor: "#6366f1",
	volumeProfileBar: "rgba(99, 102, 241, 0.14)",
	gapMarkerBg: "rgba(245, 158, 11, 0.08)",
	gapMarkerLine: "rgba(217, 119, 6, 0.45)",
	measureFill: "rgba(37, 99, 235, 0.08)",
	measureBorder: "#2563eb"
}, x = {
	background: "#090d16",
	grid: "rgba(148, 163, 184, 0.08)",
	border: "#1e293b",
	text: "#f1f5f9",
	textMuted: "#94a3b8",
	upColor: "#10b981",
	downColor: "#f43f5e",
	volumeUp: "rgba(16, 185, 129, 0.24)",
	volumeDown: "rgba(244, 63, 94, 0.24)",
	crosshair: "rgba(148, 163, 184, 0.4)",
	crosshairLabelBg: "#1e293b",
	crosshairLabelText: "#f8fafc",
	vpocColor: "#818cf8",
	volumeProfileBar: "rgba(129, 140, 248, 0.18)",
	gapMarkerBg: "rgba(245, 158, 11, 0.12)",
	gapMarkerLine: "rgba(251, 191, 36, 0.5)",
	measureFill: "rgba(56, 189, 248, 0.12)",
	measureBorder: "#38bdf8"
};
function S(e, t, n, r) {
	let i = e < 480 ? 58 : 72, a = Math.max(40, e - i), o = Math.max(80, t - 26), s = +!!n + +!!r, c = Math.floor(o * (s === 2 ? .18 : s === 1 ? .22 : 0)), l = Math.max(40, o - c * s), u = l, d = n ? u : 0, f = n ? c : 0;
	return n && (u += c), {
		width: e,
		height: t,
		plotLeft: 0,
		plotWidth: a,
		priceAxisWidth: i,
		timeAxisHeight: 26,
		mainTop: 0,
		mainHeight: l,
		rsiTop: d,
		rsiHeight: f,
		macdTop: r ? u : 0,
		macdHeight: r ? c : 0
	};
}
function C(e, t) {
	let n = /* @__PURE__ */ new Date(e * 1e3);
	if (t === "1day") return n.toISOString().slice(2, 10);
	let r = String(n.getUTCHours()).padStart(2, "0"), i = String(n.getUTCMinutes()).padStart(2, "0");
	return r === "00" && i === "00" ? n.toISOString().slice(5, 10) : `${r}:${i}`;
}
function w(e) {
	return (/* @__PURE__ */ new Date(e * 1e3)).toISOString().replace("T", " ").slice(5, 16);
}
function T(e) {
	return Math.round(e) + .5;
}
var E = class {
	#e;
	#t;
	#n;
	#r = 0;
	#i = 0;
	#a = 1;
	constructor(e, t) {
		let n = e.getContext("2d");
		if (!n) throw Error("Canvas 2D context is unavailable");
		this.#e = e, this.#t = n, this.#n = {
			...b,
			...t
		};
	}
	get width() {
		return this.#r;
	}
	get height() {
		return this.#i;
	}
	setTheme(e) {
		this.#n = {
			...this.#n,
			...e
		};
	}
	resize(e, t, n = 1) {
		let r = Math.max(100, Math.floor(e)), i = Math.max(80, Math.floor(t)), a = Math.max(1, Math.min(3, n));
		this.#r = r, this.#i = i, this.#a = a, this.#e.width = Math.floor(r * a), this.#e.height = Math.floor(i * a), this.#e.style.width = `${r}px`, this.#e.style.height = `${i}px`;
	}
	render(e) {
		let t = this.#t, n = this.#n, r = e.activeIndicators, i = r.has("rsi14"), o = r.has("macd"), c = S(this.#r, this.#i, i, o);
		t.save(), t.scale(this.#a, this.#a), t.fillStyle = n.background, t.fillRect(0, 0, c.width, c.height);
		let { range: l, bounds: u, volumeProfile: d, gaps: p, measure: m, measureDrag: h } = e.getVisibleFrameData(), g = e.candles, _ = c.plotWidth / Math.max(1, e.viewport.visibleBars), v = Math.max(1, Math.min(18, _ * .68));
		t.font = "11px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace", this.#o(t, c, u, n), t.save(), t.beginPath(), t.rect(c.plotLeft, c.mainTop, c.plotWidth, c.mainHeight), t.clip();
		for (let r of p) {
			let i = a(r.afterIndex - 1, l.from, e.viewport.visibleBars, c.plotLeft, c.plotWidth), o = a(r.afterIndex, l.from, e.viewport.visibleBars, c.plotLeft, c.plotWidth), s = (i + o) / 2, u = Math.max(2, Math.min(14, o - i));
			if (t.fillStyle = n.gapMarkerBg, t.fillRect(s - u / 2, c.mainTop, u, c.mainHeight), t.save(), t.strokeStyle = n.gapMarkerLine, t.lineWidth = 1, t.setLineDash([3, 3]), t.beginPath(), t.moveTo(T(s), c.mainTop), t.lineTo(T(s), c.mainTop + c.mainHeight), t.stroke(), t.restore(), _ >= 3) {
				let e = `gap ${r.missingBars}b`, n = t.measureText(e).width + 8;
				t.fillStyle = "#fef3c7", t.fillRect(s - n / 2, c.mainTop + 26, n, 15), t.fillStyle = "#92400e", t.fillText(e, s - n / 2 + 4, c.mainTop + 37);
			}
		}
		if (d.bins.length > 0 && d.maxBinVolume > 0) {
			let e = Math.min(96, c.plotWidth * .16);
			for (let r of d.bins) {
				let i = s(r.highPrice, u, c.mainTop, c.mainHeight), a = s(r.lowPrice, u, c.mainTop, c.mainHeight), o = Math.max(1, a - i - 1), l = r.volume / d.maxBinVolume * e;
				t.fillStyle = r.isVpoc ? "rgba(99, 102, 241, 0.28)" : n.volumeProfileBar, t.fillRect(c.plotWidth - l, i, l, o);
			}
			if (d.vpocPrice !== null) {
				let e = s(d.vpocPrice, u, c.mainTop, c.mainHeight);
				t.save(), t.strokeStyle = n.vpocColor, t.lineWidth = 1, t.setLineDash([4, 4]), t.beginPath(), t.moveTo(c.plotLeft, T(e)), t.lineTo(c.plotWidth, T(e)), t.stroke(), t.restore();
			}
		}
		if (l.startIdx <= l.endIdx) {
			let r = 0;
			for (let e = l.startIdx; e <= l.endIdx; e++) g[e].volume > r && (r = g[e].volume);
			if (r > 0) {
				let i = c.mainHeight * .18, o = c.mainTop + c.mainHeight;
				for (let s = l.startIdx; s <= l.endIdx; s++) {
					let u = g[s];
					if (u.volume <= 0) continue;
					let d = a(s, l.from, e.viewport.visibleBars, c.plotLeft, c.plotWidth), f = Math.max(1, u.volume / r * i);
					t.fillStyle = u.close >= u.open ? n.volumeUp : n.volumeDown, t.fillRect(Math.round(d - v / 2), Math.round(o - f), Math.max(1, Math.round(v)), Math.round(f));
				}
			}
		}
		if (l.startIdx <= l.endIdx) for (let r = l.startIdx; r <= l.endIdx; r++) {
			let i = g[r], o = a(r, l.from, e.viewport.visibleBars, c.plotLeft, c.plotWidth), d = s(i.open, u, c.mainTop, c.mainHeight), f = s(i.close, u, c.mainTop, c.mainHeight), p = s(i.high, u, c.mainTop, c.mainHeight), m = s(i.low, u, c.mainTop, c.mainHeight), h = i.close >= i.open ? n.upColor : n.downColor;
			t.strokeStyle = h, t.lineWidth = 1, t.beginPath(), t.moveTo(T(o), Math.round(p)), t.lineTo(T(o), Math.round(m)), t.stroke();
			let _ = Math.min(d, f), y = Math.max(1, Math.abs(f - d));
			t.fillStyle = h, t.fillRect(Math.round(o - v / 2), Math.round(_), Math.max(1, Math.round(v)), Math.round(y));
		}
		let y = e.indicatorCache;
		l.startIdx <= l.endIdx && (r.has("bb20") && (this.#s(t, g, l.startIdx, l.endIdx, l.from, e.viewport.visibleBars, c, u, (e) => y.bb20.get(e)?.upper, "rgba(113, 113, 122, 0.55)", 1), this.#s(t, g, l.startIdx, l.endIdx, l.from, e.viewport.visibleBars, c, u, (e) => y.bb20.get(e)?.middle, "rgba(113, 113, 122, 0.35)", 1), this.#s(t, g, l.startIdx, l.endIdx, l.from, e.viewport.visibleBars, c, u, (e) => y.bb20.get(e)?.lower, "rgba(113, 113, 122, 0.55)", 1)), r.has("ema20") && this.#s(t, g, l.startIdx, l.endIdx, l.from, e.viewport.visibleBars, c, u, (e) => y.ema20.get(e), "#2563eb", 1.5), r.has("ema50") && this.#s(t, g, l.startIdx, l.endIdx, l.from, e.viewport.visibleBars, c, u, (e) => y.ema50.get(e), "#d97706", 1.5), r.has("sma20") && this.#s(t, g, l.startIdx, l.endIdx, l.from, e.viewport.visibleBars, c, u, (e) => y.sma20.get(e), "#7c3aed", 1.5), r.has("vwap") && this.#s(t, g, l.startIdx, l.endIdx, l.from, e.viewport.visibleBars, c, u, (e) => y.vwap.get(e), "#db2777", 1.5));
		let b = /* @__PURE__ */ new Map();
		if (l.startIdx <= l.endIdx) for (let e = l.startIdx; e <= l.endIdx; e++) b.set(g[e].time, e);
		for (let n of e.annotations) if (n.type === "horizontal_line" && typeof n.price == "number") {
			let e = s(n.price, u, c.mainTop, c.mainHeight);
			if (e >= c.mainTop && e <= c.mainTop + c.mainHeight) {
				t.save(), t.strokeStyle = n.color, t.lineWidth = 1, n.author === "agent" && t.setLineDash([4, 3]), t.beginPath(), t.moveTo(c.plotLeft, T(e)), t.lineTo(c.plotWidth, T(e)), t.stroke(), t.restore();
				let r = `${n.label} ${f(n.price, u.max - u.min)}`, i = t.measureText(r).width + 8;
				t.fillStyle = n.color, t.fillRect(c.plotWidth - i - 4, e - 9, i, 17), t.fillStyle = "#ffffff", t.fillText(r, c.plotWidth - i, e + 3);
			}
		} else if (n.type === "marker" && typeof n.time == "number") {
			let r = b.get(n.time);
			if (r !== void 0) {
				let i = g[r], o = a(r, l.from, e.viewport.visibleBars, c.plotLeft, c.plotWidth), d = n.side === "belowBar", f = s(d ? i.low : i.high, u, c.mainTop, c.mainHeight), p = d ? f + 14 : f - 14;
				t.fillStyle = n.color, t.beginPath(), n.shape === "arrowUp" ? (t.moveTo(o, p - 6), t.lineTo(o - 5, p + 3), t.lineTo(o + 5, p + 3), t.closePath(), t.fill()) : n.shape === "arrowDown" ? (t.moveTo(o, p + 6), t.lineTo(o - 5, p - 3), t.lineTo(o + 5, p - 3), t.closePath(), t.fill()) : (t.arc(o, p, 4, 0, Math.PI * 2), t.fill());
				let m = t.measureText(n.label).width;
				t.fillText(n.label, o - m / 2, d ? p + 15 : p - 9);
			}
		}
		if (m && h) {
			let r = a(h.startIndex, l.from, e.viewport.visibleBars, c.plotLeft, c.plotWidth), i = a(h.endIndex, l.from, e.viewport.visibleBars, c.plotLeft, c.plotWidth), o = s(h.startPrice, u, c.mainTop, c.mainHeight), d = s(h.endPrice, u, c.mainTop, c.mainHeight), p = Math.min(r, i), g = Math.min(o, d), _ = Math.max(2, Math.abs(i - r)), v = Math.max(2, Math.abs(d - o));
			t.fillStyle = n.measureFill, t.fillRect(p, g, _, v), t.strokeStyle = n.measureBorder, t.lineWidth = 1, t.strokeRect(T(p), T(g), Math.round(_), Math.round(v));
			let y = m.deltaPrice >= 0 ? "+" : "", b = m.atrMultiple === null ? "" : ` · ${m.atrMultiple.toFixed(1)}x ATR`, x = `${y}${f(m.deltaPrice, u.max - u.min)} (${y}${m.deltaPct.toFixed(2)}%) · ${m.barCount} bars (${m.durationLabel})${b}`, S = t.measureText(x).width + 14, C = Math.max(8, Math.min(c.plotWidth - S - 8, p)), w = g > 28 ? g - 24 : g + v + 6;
			t.fillStyle = "#18181b", t.fillRect(C, w, S, 20), t.fillStyle = "#ffffff", t.fillText(x, C + 7, w + 13);
		}
		if (g.length > 0) {
			let e = g[g.length - 1], r = s(e.close, u, c.mainTop, c.mainHeight);
			if (r >= c.mainTop && r <= c.mainTop + c.mainHeight) {
				let i = e.close >= e.open ? n.upColor : n.downColor;
				t.save(), t.strokeStyle = i, t.lineWidth = 1, t.setLineDash([2, 2]), t.beginPath(), t.moveTo(c.plotLeft, T(r)), t.lineTo(c.plotWidth, T(r)), t.stroke(), t.restore();
			}
		}
		if (t.restore(), g.length > 0) {
			let e = g[g.length - 1], r = s(e.close, u, c.mainTop, c.mainHeight);
			if (r >= c.mainTop && r <= c.mainTop + c.mainHeight) {
				let i = e.close >= e.open ? n.upColor : n.downColor;
				this.#f(t, c, r, f(e.close, u.max - u.min), i, "#ffffff");
			}
		}
		if (d.vpocPrice !== null) {
			let e = s(d.vpocPrice, u, c.mainTop, c.mainHeight);
			e >= c.mainTop && e <= c.mainTop + c.mainHeight && this.#f(t, c, e, `VPOC ${f(d.vpocPrice, u.max - u.min)}`, n.vpocColor, "#ffffff");
		}
		i && this.#c(t, e, c, l.startIdx, l.endIdx, l.from, n), o && this.#l(t, e, c, l.startIdx, l.endIdx, l.from, n), this.#u(t, e, c, l.startIdx, l.endIdx, l.from, n);
		let x = e.crosshair;
		return x.active && x.x >= c.plotLeft && x.x <= c.plotWidth && this.#d(t, e, c, u, n), this.#p(t, e, c, n), t.restore(), c;
	}
	#o(e, t, n, r) {
		let i = d(n, 6), a = n.max - n.min;
		e.lineWidth = 1;
		for (let o of i) {
			let i = s(o, n, t.mainTop, t.mainHeight);
			i < t.mainTop + 8 || i > t.mainTop + t.mainHeight - 8 || (e.strokeStyle = r.grid, e.beginPath(), e.moveTo(t.plotLeft, T(i)), e.lineTo(t.plotWidth, T(i)), e.stroke(), e.fillStyle = r.textMuted, e.fillText(f(o, a), t.plotWidth + 8, i + 4));
		}
		e.strokeStyle = r.border, e.beginPath(), e.moveTo(T(t.plotWidth), 0), e.lineTo(T(t.plotWidth), t.height - t.timeAxisHeight), e.stroke();
	}
	#s(e, t, n, r, i, o, c, l, u, d, f) {
		e.save(), e.strokeStyle = d, e.lineWidth = f, e.beginPath();
		let p = !1;
		for (let d = n; d <= r; d++) {
			let n = u(t[d].time);
			if (n === void 0 || !Number.isFinite(n)) {
				p = !1;
				continue;
			}
			let r = a(d, i, o, c.plotLeft, c.plotWidth), f = s(n, l, c.mainTop, c.mainHeight);
			p ? e.lineTo(r, f) : (e.moveTo(r, f), p = !0);
		}
		e.stroke(), e.restore();
	}
	#c(e, t, n, r, i, o, c) {
		let l = n.rsiTop, u = n.rsiHeight, d = {
			min: 0,
			max: 100
		};
		e.strokeStyle = c.border, e.beginPath(), e.moveTo(0, T(l)), e.lineTo(n.width, T(l)), e.stroke();
		for (let t of [{
			val: 70,
			color: "rgba(242, 54, 69, 0.35)"
		}, {
			val: 30,
			color: "rgba(8, 153, 129, 0.35)"
		}]) {
			let r = s(t.val, d, l, u);
			e.save(), e.strokeStyle = t.color, e.setLineDash([3, 3]), e.beginPath(), e.moveTo(n.plotLeft, T(r)), e.lineTo(n.plotWidth, T(r)), e.stroke(), e.restore(), e.fillStyle = c.textMuted, e.fillText(String(t.val), n.plotWidth + 8, r + 3);
		}
		e.save(), e.beginPath(), e.rect(n.plotLeft, l, n.plotWidth, u), e.clip();
		let f = t.indicatorCache.rsi14, p = t.candles;
		e.strokeStyle = "#2563eb", e.lineWidth = 1.5, e.beginPath();
		let m = !1;
		for (let c = r; c <= i; c++) {
			let r = f.get(p[c].time);
			if (r === void 0) {
				m = !1;
				continue;
			}
			let i = a(c, o, t.viewport.visibleBars, n.plotLeft, n.plotWidth), h = s(r, d, l, u);
			m ? e.lineTo(i, h) : (e.moveTo(i, h), m = !0);
		}
		if (e.stroke(), e.restore(), p.length > 0) {
			let t = f.get(p[p.length - 1].time);
			if (t !== void 0) {
				let r = s(t, d, l, u);
				this.#f(e, n, r, t.toFixed(1), "#2563eb", "#ffffff");
			}
		}
		e.fillStyle = c.textMuted, e.fillText("RSI(14)", 8, l + 14);
	}
	#l(e, t, n, r, i, o, c) {
		let l = n.macdTop, u = n.macdHeight, d = t.indicatorCache.macd, f = t.candles;
		e.strokeStyle = c.border, e.beginPath(), e.moveTo(0, T(l)), e.lineTo(n.width, T(l)), e.stroke();
		let p = 1e400, m = -1e400;
		for (let e = r; e <= i; e++) {
			let t = d.get(f[e].time);
			t && (p = Math.min(p, t.macd, t.signal, t.histogram, 0), m = Math.max(m, t.macd, t.signal, t.histogram, 0));
		}
		Number.isFinite(p) && Number.isFinite(m) && p !== m || (p = -1, m = 1);
		let h = (m - p) * .15, g = {
			min: p - h,
			max: m + h
		}, _ = s(0, g, l, u);
		e.save(), e.beginPath(), e.rect(n.plotLeft, l, n.plotWidth, u), e.clip(), e.strokeStyle = c.grid, e.beginPath(), e.moveTo(n.plotLeft, T(_)), e.lineTo(n.plotWidth, T(_)), e.stroke();
		let v = n.plotWidth / Math.max(1, t.viewport.visibleBars), y = Math.max(1, Math.min(12, v * .6));
		for (let c = r; c <= i; c++) {
			let r = d.get(f[c].time);
			if (!r) continue;
			let i = a(c, o, t.viewport.visibleBars, n.plotLeft, n.plotWidth), p = s(r.histogram, g, l, u);
			e.fillStyle = r.histogram >= 0 ? "rgba(8, 153, 129, 0.45)" : "rgba(242, 54, 69, 0.45)", e.fillRect(Math.round(i - y / 2), Math.round(Math.min(_, p)), Math.max(1, Math.round(y)), Math.max(1, Math.abs(Math.round(p - _))));
		}
		for (let c of [{
			pick: (e) => e.macd,
			color: "#2563eb"
		}, {
			pick: (e) => e.signal,
			color: "#ea580c"
		}]) {
			e.strokeStyle = c.color, e.lineWidth = 1.3, e.beginPath();
			let p = !1;
			for (let m = r; m <= i; m++) {
				let r = d.get(f[m].time);
				if (!r) {
					p = !1;
					continue;
				}
				let i = a(m, o, t.viewport.visibleBars, n.plotLeft, n.plotWidth), h = s(c.pick(r), g, l, u);
				p ? e.lineTo(i, h) : (e.moveTo(i, h), p = !0);
			}
			e.stroke();
		}
		e.restore(), e.fillStyle = c.textMuted, e.fillText("MACD(12,26,9)", 8, l + 14);
	}
	#u(e, t, n, r, i, o, s) {
		let c = n.height - n.timeAxisHeight;
		if (e.strokeStyle = s.border, e.beginPath(), e.moveTo(0, T(c)), e.lineTo(n.width, T(c)), e.stroke(), r > i) return;
		let l = t.candles, u = n.plotWidth / Math.max(1, t.viewport.visibleBars), d = Math.max(1, Math.ceil(76 / Math.max(.5, u)));
		e.fillStyle = s.textMuted;
		let f = -1e400;
		for (let u = r; u <= i; u += d) {
			let r = a(u, o, t.viewport.visibleBars, n.plotLeft, n.plotWidth);
			if (r < n.plotLeft + 24 || r > n.plotWidth - 24 || r - f < 76) continue;
			e.strokeStyle = s.grid, e.beginPath(), e.moveTo(T(r), n.mainTop), e.lineTo(T(r), c), e.stroke();
			let i = C(l[u].time, t.interval), d = e.measureText(i).width;
			e.fillStyle = s.textMuted, e.fillText(i, r - d / 2, c + 17), f = r;
		}
	}
	#d(e, t, n, r, i) {
		let a = t.crosshair, o = n.height - n.timeAxisHeight;
		if (e.save(), e.strokeStyle = i.crosshair, e.lineWidth = 1, e.setLineDash([3, 3]), e.beginPath(), e.moveTo(T(a.x), 0), e.lineTo(T(a.x), o), e.stroke(), a.y >= 0 && a.y <= o && (e.beginPath(), e.moveTo(n.plotLeft, T(a.y)), e.lineTo(n.plotWidth, T(a.y)), e.stroke()), e.restore(), a.y >= n.mainTop && a.y <= n.mainTop + n.mainHeight) {
			let t = r.max - r.min, o = 1 - (a.y - n.mainTop) / Math.max(1, n.mainHeight), s = r.min + o * t;
			this.#f(e, n, a.y, f(s, t), i.crosshairLabelBg, i.crosshairLabelText);
		}
		if (a.hoverIndex !== null && t.candles[a.hoverIndex]) {
			let r = w(t.candles[a.hoverIndex].time), s = e.measureText(r).width + 12, c = Math.max(2, Math.min(n.plotWidth - s - 2, a.x - s / 2));
			e.fillStyle = i.crosshairLabelBg, e.fillRect(c, o + 3, s, 19), e.fillStyle = i.crosshairLabelText, e.fillText(r, c + 6, o + 16);
		}
	}
	#f(e, t, n, r, i, a) {
		let o = Math.max(9, Math.min(t.height - 36, n));
		e.fillStyle = i, e.fillRect(t.plotWidth + 1, Math.round(o - 9), t.priceAxisWidth - 2, 18), e.fillStyle = a, e.fillText(r, t.plotWidth + 7, Math.round(o + 4));
	}
	#p(e, t, n, r) {
		let i = t.candles;
		if (i.length === 0) return;
		let a = t.crosshair, o = a.active && a.hoverIndex !== null && i[a.hoverIndex] ? i[a.hoverIndex] : i[i.length - 1], s = o.close - o.open, c = o.open > 0 ? s / o.open * 100 : 0, l = s >= 0, u = Math.abs(o.close), d = (e) => f(e, u < 10 ? .1 : 10), p = [
			{
				text: `${t.symbol} · ${t.interval}`,
				color: r.text
			},
			{
				text: ` ${o.datetime}  `,
				color: r.textMuted
			},
			{
				text: `O ${d(o.open)}  `,
				color: r.text
			},
			{
				text: `H ${d(o.high)}  `,
				color: r.upColor
			},
			{
				text: `L ${d(o.low)}  `,
				color: r.downColor
			},
			{
				text: `C ${d(o.close)}  `,
				color: r.text
			},
			{
				text: `${l ? "+" : ""}${d(s)} (${l ? "+" : ""}${c.toFixed(2)}%)  `,
				color: l ? r.upColor : r.downColor
			},
			{
				text: `Vol ${Math.round(o.volume).toLocaleString()}`,
				color: r.textMuted
			}
		], m = 10, h = p.reduce((t, n) => t + e.measureText(n.text).width, 0);
		e.save(), e.globalAlpha = .88, e.fillStyle = r.background, e.fillRect(6, 5, Math.min(n.plotWidth - 12, h + 8), 18), e.restore();
		for (let t of p) {
			if (m > n.plotWidth - 24) break;
			e.fillStyle = t.color, e.fillText(t.text, m, 18), m += e.measureText(t.text).width;
		}
	}
};
// src/lib/candle-aggregator.ts
function D(e) {
	switch (e) {
		case "1min": return 60;
		case "5min": return 300;
		case "15min": return 900;
		case "1h": return 3600;
		case "1day": return 86400;
	}
}
function O(e, t) {
	let n = D(t), r = Math.floor(e);
	return r - r % n;
}
function k(e) {
	return (/* @__PURE__ */ new Date(e * 1e3)).toISOString().replace("T", " ").slice(0, 19);
}
function A(e, t, n) {
	if (!Number.isFinite(t.price) || t.price <= 0 || !Number.isFinite(t.timestamp) || t.timestamp <= 0) return {
		state: e,
		rolledOver: !1,
		ignored: !0,
		reason: "invalid_tick"
	};
	let r = `${t.timestamp}:${t.price}:${t.dayVolume ?? ""}`;
	if (e.lastTickKey && e.lastTickKey === r) return {
		state: e,
		rolledOver: !1,
		ignored: !0,
		reason: "duplicate"
	};
	let i = O(t.timestamp, n), a = e.candle;
	if (a && i < a.time) return {
		state: e,
		rolledOver: !1,
		ignored: !0,
		reason: "out_of_order"
	};
	let o = 0, s = e.lastDayVolume;
	return typeof t.dayVolume == "number" && Number.isFinite(t.dayVolume) && t.dayVolume >= 0 && (typeof e.lastDayVolume == "number" && t.dayVolume >= e.lastDayVolume && (o = t.dayVolume - e.lastDayVolume), s = t.dayVolume), !a || i > a.time ? {
		state: {
			candle: {
				time: i,
				datetime: k(i),
				open: t.price,
				high: t.price,
				low: t.price,
				close: t.price,
				volume: o
			},
			lastDayVolume: s,
			lastTickKey: r
		},
		rolledOver: !!a,
		ignored: !1
	} : {
		state: {
			candle: {
				...a,
				high: Math.max(a.high, t.price),
				low: Math.min(a.low, t.price),
				close: t.price,
				volume: a.volume + o
			},
			lastDayVolume: s,
			lastTickKey: r
		},
		rolledOver: !1,
		ignored: !1
	};
}
function j(e, t, n = 500) {
	if (e.length === 0) return [t];
	let r = e[e.length - 1];
	if (t.time < r.time) return e;
	if (t.time === r.time) {
		let n = {
			...r,
			high: Math.max(r.high, t.high),
			low: Math.min(r.low, t.low),
			close: t.close,
			volume: Math.max(r.volume, t.volume)
		};
		return [...e.slice(0, -1), n];
	}
	let i = [...e, t];
	return i.length > n ? i.slice(i.length - n) : i;
}
// src/lib/indicators.ts
var M = (e, t = 4) => {
	if (!Number.isFinite(e)) return 0;
	let n = 10 ** t;
	return Math.round(e * n) / n;
};
function N(e, t) {
	if (t <= 0 || e.length < t) return [];
	let n = [], r = 0;
	for (let i = 0; i < e.length; i++) {
		let a = e[i].close;
		if (!Number.isFinite(a)) return [];
		r += a, i >= t && (r -= e[i - t].close), i >= t - 1 && n.push({
			time: e[i].time,
			value: M(r / t)
		});
	}
	return n;
}
function P(e, t) {
	if (t <= 0 || e.length < t) return [];
	let n = 2 / (t + 1), r = [], i = 0;
	for (let n = 0; n < t; n++) {
		if (!Number.isFinite(e[n].close)) return [];
		i += e[n].close;
	}
	let a = i / t;
	r.push({
		time: e[t - 1].time,
		value: a
	});
	for (let i = t; i < e.length; i++) {
		let t = e[i].close;
		if (!Number.isFinite(t)) break;
		a = t * n + a * (1 - n), r.push({
			time: e[i].time,
			value: a
		});
	}
	return r;
}
function F(e, t) {
	return P(e, t).map((e) => ({
		time: e.time,
		value: M(e.value)
	}));
}
function I(e, t = 20, n = 2) {
	if (t <= 0 || e.length < t) return [];
	let r = [];
	for (let i = t - 1; i < e.length; i++) {
		let a = 0;
		for (let n = i - t + 1; n <= i; n++) a += e[n].close;
		let o = a / t, s = 0;
		for (let n = i - t + 1; n <= i; n++) {
			let t = e[n].close - o;
			s += t * t;
		}
		let c = Math.sqrt(s / t);
		r.push({
			time: e[i].time,
			upper: M(o + n * c),
			middle: M(o),
			lower: M(o - n * c)
		});
	}
	return r;
}
function L(e) {
	let t = "", n = 0, r = 0, i = [];
	for (let a of e) {
		let e = (/* @__PURE__ */ new Date(a.time * 1e3)).toISOString().slice(0, 10);
		e !== t && (t = e, n = 0, r = 0);
		let o = (a.high + a.low + a.close) / 3;
		Number.isFinite(o) && Number.isFinite(a.volume) && a.volume > 0 && (n += o * a.volume, r += a.volume), r > 0 && i.push({
			time: a.time,
			value: M(n / r)
		});
	}
	return i;
}
function R(e, t = 14) {
	if (t <= 0 || e.length <= t) return [];
	let n = [], r = 0, i = 0;
	for (let n = 1; n <= t; n++) {
		let t = e[n].close - e[n - 1].close;
		t >= 0 ? r += t : i += Math.abs(t);
	}
	let a = r / t, o = i / t, s = (e, t) => e === 0 && t === 0 ? 50 : t === 0 ? 100 : M(100 - 100 / (1 + e / t), 2);
	n.push({
		time: e[t].time,
		value: s(a, o)
	});
	for (let r = t + 1; r < e.length; r++) {
		let i = e[r].close - e[r - 1].close, c = i > 0 ? i : 0, l = i < 0 ? Math.abs(i) : 0;
		a = (a * (t - 1) + c) / t, o = (o * (t - 1) + l) / t, n.push({
			time: e[r].time,
			value: s(a, o)
		});
	}
	return n;
}
function z(e, t) {
	if (t <= 0 || e.length < t) return [];
	let n = 2 / (t + 1), r = [], i = 0;
	for (let n = 0; n < t; n++) i += e[n];
	let a = i / t;
	r.push(a);
	for (let i = t; i < e.length; i++) a = e[i] * n + a * (1 - n), r.push(a);
	return r;
}
function B(e, t = 12, n = 26, r = 9) {
	if (e.length < n + r - 1) return [];
	let i = P(e, t), a = P(e, n), o = new Map(a.map((e) => [e.time, e.value])), s = [];
	for (let e of i) {
		let t = o.get(e.time);
		t !== void 0 && s.push({
			time: e.time,
			value: e.value - t
		});
	}
	if (s.length < r) return [];
	let c = z(s.map((e) => e.value), r), l = s.length - c.length, u = [];
	for (let e = 0; e < c.length; e++) {
		let t = s[e + l], n = c[e];
		u.push({
			time: t.time,
			macd: M(t.value),
			signal: M(n),
			histogram: M(t.value - n)
		});
	}
	return u;
}
// src/chart-core/state.ts
function V(e) {
	let t = /* @__PURE__ */ new Map();
	for (let n of e) t.set(n.time, n.value);
	return t;
}
var H = class {
	#e = "BTC/USD";
	#t = "1min";
	#n = [];
	#r = { candle: null };
	#i = /* @__PURE__ */ new Set(["ema20", "rsi14"]);
	#a = [];
	#o = !0;
	#s = !0;
	#c = {
		visibleBars: 90,
		rightLogical: 95,
		priceScaleFactor: 1,
		priceOffset: 0
	};
	#l = {
		active: !1,
		x: 0,
		y: 0,
		hoverIndex: null
	};
	#u = null;
	#d = {
		ema20: /* @__PURE__ */ new Map(),
		ema50: /* @__PURE__ */ new Map(),
		sma20: /* @__PURE__ */ new Map(),
		vwap: /* @__PURE__ */ new Map(),
		bb20: /* @__PURE__ */ new Map(),
		rsi14: /* @__PURE__ */ new Map(),
		macd: /* @__PURE__ */ new Map()
	};
	get symbol() {
		return this.#e;
	}
	get interval() {
		return this.#t;
	}
	get totalBars() {
		return this.#n.length;
	}
	get viewport() {
		return { ...this.#c };
	}
	get activeIndicators() {
		return new Set(this.#i);
	}
	get annotations() {
		return [...this.#a];
	}
	get showVolumeProfile() {
		return this.#o;
	}
	get showGapMarkers() {
		return this.#s;
	}
	get crosshair() {
		return { ...this.#l };
	}
	get candles() {
		return this.#n;
	}
	get indicatorCache() {
		return this.#d;
	}
	setShowVolumeProfile(e) {
		this.#o = e;
	}
	setShowGapMarkers(e) {
		this.#s = e;
	}
	setAnnotations(e) {
		this.#a = [...e];
	}
	setIndicators(e) {
		this.#i = new Set(e), this.#f();
	}
	setTimeframe(e, t) {
		this.#t = e, t && (this.#e = t.trim().toUpperCase());
	}
	setHistory(e, t, n) {
		let r = this.#n.length, i = r > 0 ? this.#n[0].time : null, a = this.#c.rightLogical;
		t && (this.#t = t), n?.symbol && (this.#e = n.symbol.trim().toUpperCase());
		let o = /* @__PURE__ */ new Set(), s = [];
		for (let t of e) !t || !Number.isFinite(t.time) || !Number.isFinite(t.open) || !Number.isFinite(t.high) || !Number.isFinite(t.low) || !Number.isFinite(t.close) || t.open <= 0 || t.high <= 0 || t.low <= 0 || t.close <= 0 || o.has(t.time) || (o.add(t.time), s.push({
			time: Math.floor(t.time),
			datetime: t.datetime,
			open: t.open,
			high: Math.max(t.high, t.open, t.close),
			low: Math.min(t.low, t.open, t.close),
			close: t.close,
			volume: Number.isFinite(t.volume) && t.volume >= 0 ? t.volume : 0
		}));
		if (s.sort((e, t) => e.time - t.time), this.#n = s, this.#r = { candle: s.length > 0 ? { ...s[s.length - 1] } : null }, this.#u = null, this.#f(), n?.preserveViewport && i !== null && s.length > r && s[0].time < i) {
			let e = s.length - r;
			this.#c.rightLogical = m(a + e, s.length, this.#c.visibleBars);
		} else n?.preserveViewport || this.fitContent();
	}
	pushTick(e) {
		if ("open" in e && "high" in e && "low" in e && "close" in e) {
			let t = e;
			if (!Number.isFinite(t.time) || !Number.isFinite(t.open) || !Number.isFinite(t.high) || !Number.isFinite(t.low) || !Number.isFinite(t.close) || t.open <= 0 || t.close <= 0) return {
				accepted: !1,
				rolledOver: !1
			};
			let n = this.#n.length > 0 ? this.#n[this.#n.length - 1] : null;
			if (n && t.time < n.time) return {
				accepted: !1,
				rolledOver: !1
			};
			let r = !!(n && t.time > n.time);
			return this.#n = j(this.#n, t, 1e3), this.#r = { candle: { ...this.#n[this.#n.length - 1] } }, r && this.#c.rightLogical >= this.#n.length - 3 && (this.#c.rightLogical += 1), this.#p(), {
				accepted: !0,
				rolledOver: r
			};
		}
		let t = e, n = A(this.#r, t, this.#t);
		return n.ignored || !n.state.candle ? {
			accepted: !1,
			rolledOver: !1
		} : (this.#r = n.state, this.#n = j(this.#n, n.state.candle, 1e3), n.rolledOver && this.#c.rightLogical >= this.#n.length - 3 && (this.#c.rightLogical += 1), this.#p(), {
			accepted: !0,
			rolledOver: n.rolledOver
		});
	}
	fitContent() {
		let e = this.#n.length, t = Math.max(8, Math.min(800, e > 0 ? e + 5 : 90));
		this.#c = {
			visibleBars: t,
			rightLogical: e > 0 ? e - 1 + 5 : t,
			priceScaleFactor: 1,
			priceOffset: 0
		};
	}
	resetPriceScale() {
		this.#c.priceScaleFactor = 1, this.#c.priceOffset = 0;
	}
	panByPixels(e, t) {
		if (t <= 0 || this.#n.length === 0) return;
		let n = e / t * this.#c.visibleBars;
		this.#c.rightLogical = m(this.#c.rightLogical - n, this.#n.length, this.#c.visibleBars);
	}
	panPriceByPixels(e, t, n) {
		if (t <= 0) return;
		let r = n.max - n.min, i = e / t * r;
		this.#c.priceOffset += i;
	}
	zoomAtRatio(e, t) {
		this.#c = p(this.#c, this.#n.length, e, t);
	}
	scalePriceAxis(e) {
		let t = Math.exp(e * .006);
		this.#c.priceScaleFactor = Math.max(.2, Math.min(5, this.#c.priceScaleFactor * t));
	}
	setCrosshair(e, t, n) {
		this.#l = {
			active: !0,
			x: e,
			y: t,
			hoverIndex: n !== null && n >= 0 && n < this.#n.length ? n : null
		};
	}
	clearCrosshair() {
		this.#l = {
			active: !1,
			x: 0,
			y: 0,
			hoverIndex: null
		};
	}
	startMeasure(e, t) {
		if (this.#n.length === 0) return;
		let n = Math.max(0, Math.min(this.#n.length - 1, e));
		this.#u = {
			active: !0,
			startIndex: n,
			startPrice: t,
			endIndex: n,
			endPrice: t
		};
	}
	updateMeasure(e, t) {
		this.#u && this.#n.length !== 0 && (this.#u.endIndex = Math.max(0, Math.min(this.#n.length - 1, e)), this.#u.endPrice = t);
	}
	finishMeasure() {
		this.#u && (this.#u.active = !1);
	}
	clearMeasure() {
		this.#u = null;
	}
	getVisibleRange() {
		return i(this.#n.length, this.#c);
	}
	getVisibleFrameData() {
		let e = this.getVisibleRange(), t = [];
		if (e.startIdx <= e.endIdx) for (let n = e.startIdx; n <= e.endIdx; n++) {
			let e = this.#n[n].time;
			if (this.#i.has("ema20")) {
				let n = this.#d.ema20.get(e);
				n !== void 0 && t.push(n);
			}
			if (this.#i.has("ema50")) {
				let n = this.#d.ema50.get(e);
				n !== void 0 && t.push(n);
			}
			if (this.#i.has("sma20")) {
				let n = this.#d.sma20.get(e);
				n !== void 0 && t.push(n);
			}
			if (this.#i.has("vwap")) {
				let n = this.#d.vwap.get(e);
				n !== void 0 && t.push(n);
			}
			if (this.#i.has("bb20")) {
				let n = this.#d.bb20.get(e);
				n && t.push(n.upper, n.lower);
			}
		}
		let n = l(this.#n, e.startIdx, e.endIdx, t, this.#c);
		return {
			range: e,
			bounds: n,
			volumeProfile: this.#o ? h(this.#n, e.startIdx, e.endIdx, n, 22) : {
				bins: [],
				vpocPrice: null,
				maxBinVolume: 0
			},
			gaps: this.#s ? g(this.#n, e.startIdx, e.endIdx, this.#t) : [],
			measure: this.#u ? y(this.#n, this.#u.startIndex, this.#u.endIndex, this.#u.startPrice, this.#u.endPrice) : null,
			measureDrag: this.#u ? { ...this.#u } : null
		};
	}
	getSnapshot() {
		let e = this.getVisibleFrameData(), t = this.#n.length > 0 ? { ...this.#n[this.#n.length - 1] } : null, n = this.#l.hoverIndex !== null && this.#n[this.#l.hoverIndex] ? { ...this.#n[this.#l.hoverIndex] } : null;
		return {
			symbol: this.#e,
			interval: this.#t,
			totalBars: this.#n.length,
			visibleRange: e.range,
			priceBounds: e.bounds,
			latestCandle: t,
			hoveredCandle: n,
			activeIndicators: Array.from(this.#i),
			gapCount: e.gaps.length,
			vpocPrice: e.volumeProfile.vpocPrice,
			measure: e.measure
		};
	}
	#f() {
		let e = this.#n;
		this.#d = {
			ema20: this.#i.has("ema20") ? V(F(e, 20)) : /* @__PURE__ */ new Map(),
			ema50: this.#i.has("ema50") ? V(F(e, 50)) : /* @__PURE__ */ new Map(),
			sma20: this.#i.has("sma20") ? V(N(e, 20)) : /* @__PURE__ */ new Map(),
			vwap: this.#i.has("vwap") ? V(L(e)) : /* @__PURE__ */ new Map(),
			bb20: this.#i.has("bb20") ? new Map(I(e, 20, 2).map((e) => [e.time, e])) : /* @__PURE__ */ new Map(),
			rsi14: this.#i.has("rsi14") ? V(R(e, 14)) : /* @__PURE__ */ new Map(),
			macd: this.#i.has("macd") ? new Map(B(e, 12, 26, 9).map((e) => [e.time, e])) : /* @__PURE__ */ new Map()
		};
	}
	#p() {
		let e = this.#n;
		if (e.length !== 0) {
			if (this.#i.has("ema20")) {
				let t = F(e, 20);
				t.length && this.#d.ema20.set(t[t.length - 1].time, t[t.length - 1].value);
			}
			if (this.#i.has("ema50")) {
				let t = F(e, 50);
				t.length && this.#d.ema50.set(t[t.length - 1].time, t[t.length - 1].value);
			}
			if (this.#i.has("sma20")) {
				let t = N(e.slice(-25), 20);
				t.length && this.#d.sma20.set(t[t.length - 1].time, t[t.length - 1].value);
			}
			if (this.#i.has("vwap")) {
				let t = L(e);
				t.length && this.#d.vwap.set(t[t.length - 1].time, t[t.length - 1].value);
			}
			if (this.#i.has("bb20")) {
				let t = I(e.slice(-25), 20, 2);
				t.length && this.#d.bb20.set(t[t.length - 1].time, t[t.length - 1]);
			}
			if (this.#i.has("rsi14")) {
				let t = R(e, 14);
				t.length && this.#d.rsi14.set(t[t.length - 1].time, t[t.length - 1].value);
			}
			if (this.#i.has("macd")) {
				let t = B(e, 12, 26, 9);
				t.length && this.#d.macd.set(t[t.length - 1].time, t[t.length - 1]);
			}
		}
	}
};
// src/chart-core/index.ts
function U(e, t = {}) {
	let n = new H();
	t.interval ? n.setTimeframe(t.interval, t.symbol) : t.symbol && n.setTimeframe("1min", t.symbol), t.showVolumeProfile !== void 0 && n.setShowVolumeProfile(t.showVolumeProfile), t.showGapMarkers !== void 0 && n.setShowGapMarkers(t.showGapMarkers);
	let r = document.createElement("canvas");
	r.style.display = "block", r.style.width = "100%", r.style.height = "100%", r.style.touchAction = "none", r.style.userSelect = "none", e.appendChild(r);
	let i = new E(r, t.theme), a = /* @__PURE__ */ new Set();
	t.onVisibleRangeChange && a.add(t.onVisibleRangeChange);
	let s = !1, l = null, u = !1, d = "none", f = 0, p = 0, m = null, h = () => {
		let e = n.getVisibleRange();
		for (let t of a) try {
			t(e);
		} catch {}
	}, g = () => {
		s || (u = !0, l === null && (l = requestAnimationFrame(() => {
			l = null, !s && u && (u = !1, i.render(n));
		})));
	}, _ = () => S(i.width || e.clientWidth || 600, i.height || e.clientHeight || 400, n.activeIndicators.has("rsi14"), n.activeIndicators.has("macd")), v = (t, n) => {
		if (s) return;
		let r = t ?? e.clientWidth, a = n ?? e.clientHeight;
		if (r <= 0 || a <= 0) return;
		let o = typeof window < "u" && window.devicePixelRatio || 1;
		i.resize(r, a, o), g();
	};
	v();
	let y = null;
	typeof ResizeObserver < "u" && (y = new ResizeObserver((e) => {
		for (let t of e) v(t.contentRect.width, t.contentRect.height);
	}), y.observe(e));
	let b = (e, t) => {
		let n = r.getBoundingClientRect();
		return {
			x: e - n.left,
			y: t - n.top
		};
	}, x = (e) => {
		if (s) return;
		let { x: t, y: i } = b(e.clientX, e.clientY), a = _();
		if (f = t, p = i, e.shiftKey && t <= a.plotWidth && i <= a.mainHeight) {
			d = "measure";
			let s = n.getVisibleFrameData(), l = Math.round(o(t, s.range.from, n.viewport.visibleBars, a.plotLeft, a.plotWidth)), u = c(i, s.bounds, a.mainTop, a.mainHeight);
			n.startMeasure(l, u), r.setPointerCapture?.(e.pointerId), g();
		} else !e.shiftKey && n.getVisibleFrameData().measureDrag && n.clearMeasure(), d = t > a.plotWidth && i < a.height - a.timeAxisHeight ? "price_scale" : i >= a.height - a.timeAxisHeight ? "time_scale" : "pan", r.setPointerCapture?.(e.pointerId);
	}, C = (e) => {
		if (s) return;
		let { x: t, y: r } = b(e.clientX, e.clientY), i = _(), a = n.getVisibleFrameData();
		if (d === "pan") {
			let e = t - f, o = r - p;
			n.panByPixels(e, i.plotWidth), n.viewport.priceScaleFactor !== 1 && n.panPriceByPixels(o, i.mainHeight, a.bounds), f = t, p = r, h(), g();
			return;
		}
		if (d === "price_scale") {
			let e = r - p;
			n.scalePriceAxis(e), p = r, g();
			return;
		}
		if (d === "time_scale") {
			let e = t - f, r = Math.exp(-e * .008);
			n.zoomAtRatio(r, .5), f = t, h(), g();
			return;
		}
		if (d === "measure") {
			let e = Math.round(o(t, a.range.from, n.viewport.visibleBars, i.plotLeft, i.plotWidth)), s = c(r, a.bounds, i.mainTop, i.mainHeight);
			n.updateMeasure(e, s), g();
			return;
		}
		let l = o(t, a.range.from, n.viewport.visibleBars, i.plotLeft, i.plotWidth), u = Math.round(l);
		n.setCrosshair(t, r, u), g();
	}, w = (e) => {
		d === "measure" && (n.finishMeasure(), g()), d = "none", r.hasPointerCapture?.(e.pointerId) && r.releasePointerCapture(e.pointerId);
	}, T = () => {
		d === "none" && (n.clearCrosshair(), g());
	}, D = (e) => {
		let { x: t } = b(e.clientX, e.clientY);
		t > _().plotWidth ? n.resetPriceScale() : (n.clearMeasure(), n.fitContent(), h()), g();
	}, O = (e) => {
		if (s) return;
		e.preventDefault(), e.stopPropagation();
		let { x: t } = b(e.clientX, e.clientY), r = _(), i = Math.max(0, Math.min(1, t / Math.max(1, r.plotWidth)));
		if (!e.ctrlKey && Math.abs(e.deltaX) > Math.abs(e.deltaY) && e.deltaX !== 0) {
			n.panByPixels(-e.deltaX, r.plotWidth), h(), g();
			return;
		}
		let a = e.ctrlKey ? .015 : .0022, o = Math.max(-80, Math.min(80, e.deltaY)), c = Math.exp(o * a);
		n.zoomAtRatio(c, i), h(), g();
	}, k = (e) => {
		if (e.touches.length === 2) {
			let t = e.touches[0].clientX - e.touches[1].clientX, n = e.touches[0].clientY - e.touches[1].clientY;
			m = Math.hypot(t, n);
		}
	}, A = (e) => {
		if (e.touches.length === 2 && m && m > 0) {
			e.preventDefault();
			let t = e.touches[0].clientX - e.touches[1].clientX, r = e.touches[0].clientY - e.touches[1].clientY, i = Math.hypot(t, r);
			if (i > 0) {
				let t = (e.touches[0].clientX + e.touches[1].clientX) / 2, { x: r } = b(t, 0), a = _(), o = Math.max(0, Math.min(1, r / Math.max(1, a.plotWidth))), s = m / i;
				n.zoomAtRatio(s, o), m = i, h(), g();
			}
		}
	}, j = (e) => {
		e.touches.length < 2 && (m = null);
	};
	return r.addEventListener("pointerdown", x), r.addEventListener("pointermove", C), r.addEventListener("pointerup", w), r.addEventListener("pointercancel", w), r.addEventListener("pointerleave", T), r.addEventListener("dblclick", D), r.addEventListener("wheel", O, { passive: !1 }), r.addEventListener("touchstart", k, { passive: !0 }), r.addEventListener("touchmove", A, { passive: !1 }), r.addEventListener("touchend", j), {
		setHistory(e, t, r) {
			s || (n.setHistory(e, t, r), h(), g());
		},
		pushTick(e) {
			s || n.pushTick(e).accepted && g();
		},
		setTimeframe(e, t) {
			s || (n.setTimeframe(e, t), g());
		},
		setIndicators(e) {
			s || (n.setIndicators(e), g());
		},
		setAnnotations(e) {
			s || (n.setAnnotations(e), g());
		},
		setShowVolumeProfile(e) {
			s || (n.setShowVolumeProfile(e), g());
		},
		setShowGapMarkers(e) {
			s || (n.setShowGapMarkers(e), g());
		},
		setTheme(e) {
			s || (i.setTheme(e), g());
		},
		fitContent() {
			s || (n.fitContent(), h(), g());
		},
		resetPriceScale() {
			s || (n.resetPriceScale(), g());
		},
		resize(e, t) {
			v(e, t);
		},
		subscribeVisibleRange(e) {
			return a.add(e), () => {
				a.delete(e);
			};
		},
		getSnapshot() {
			return n.getSnapshot();
		},
		destroy() {
			s || (s = !0, l !== null && (cancelAnimationFrame(l), l = null), y?.disconnect(), y = null, a.clear(), r.removeEventListener("pointerdown", x), r.removeEventListener("pointermove", C), r.removeEventListener("pointerup", w), r.removeEventListener("pointercancel", w), r.removeEventListener("pointerleave", T), r.removeEventListener("dblclick", D), r.removeEventListener("wheel", O), r.removeEventListener("touchstart", k), r.removeEventListener("touchmove", A), r.removeEventListener("touchend", j), r.remove());
		}
	};
}
export { H as ChartStateModel, x as DEFAULT_DARK_THEME, b as DEFAULT_LIGHT_THEME, n as DEFAULT_RIGHT_OFFSET_BARS, t as MAX_VISIBLE_BARS, e as MIN_VISIBLE_BARS, m as clampRightLogical, _ as computeATR, y as computeRangeMeasurement, l as computeVisiblePriceBounds, h as computeVolumeProfile, p as computeZoomedViewport, U as createChart, g as detectMissingIntervals, f as formatChartPrice, v as formatDurationSeconds, d as generatePriceTicks, i as getVisibleLogicalRange, a as indexToX, r as intervalSeconds, u as niceTickStep, s as priceToY, o as xToFloatIndex, c as yToPrice };
