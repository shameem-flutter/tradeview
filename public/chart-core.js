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
	secondaryBg: "#f8fafc",
	grid: "#f1f5f9",
	border: "#e5e7eb",
	text: "#111827",
	textMuted: "#6b7280",
	accent: "#635bdb",
	upColor: "#16a37a",
	downColor: "#e05260",
	volumeUp: "rgba(22, 163, 122, 0.28)",
	volumeDown: "rgba(224, 82, 96, 0.28)",
	crosshair: "rgba(99, 91, 219, 0.45)",
	crosshairLabelBg: "#111827",
	crosshairLabelText: "#ffffff",
	tooltipBg: "rgba(255, 255, 255, 0.96)",
	tooltipBorder: "#e5e7eb",
	tooltipText: "#111827",
	vpocColor: "#635bdb",
	volumeProfileBar: "rgba(99, 91, 219, 0.14)",
	gapMarkerBg: "rgba(245, 158, 11, 0.08)",
	gapMarkerLine: "rgba(217, 119, 6, 0.45)",
	measureFill: "rgba(99, 91, 219, 0.09)",
	measureBorder: "#635bdb"
}, x = {
	background: "#090d16",
	secondaryBg: "#0c111d",
	grid: "rgba(148, 163, 184, 0.08)",
	border: "#1e293b",
	text: "#f1f5f9",
	textMuted: "#94a3b8",
	accent: "#7c74e8",
	upColor: "#10b981",
	downColor: "#f43f5e",
	volumeUp: "rgba(16, 185, 129, 0.28)",
	volumeDown: "rgba(244, 63, 94, 0.28)",
	crosshair: "rgba(124, 116, 232, 0.5)",
	crosshairLabelBg: "#1e293b",
	crosshairLabelText: "#f8fafc",
	tooltipBg: "rgba(15, 23, 42, 0.95)",
	tooltipBorder: "#334155",
	tooltipText: "#f8fafc",
	vpocColor: "#818cf8",
	volumeProfileBar: "rgba(129, 140, 248, 0.18)",
	gapMarkerBg: "rgba(245, 158, 11, 0.12)",
	gapMarkerLine: "rgba(251, 191, 36, 0.5)",
	measureFill: "rgba(124, 116, 232, 0.14)",
	measureBorder: "#7c74e8"
};
function S(e, t, n, r, i = !1) {
	let a = e < 480 ? 58 : 74, o = Math.max(40, e - a), s = Math.max(80, t - 26), c = +!!i + +!!n + +!!r, l = i ? c >= 3 ? .13 : .16 : 0, u = c >= 3 ? .15 : c === 2 ? .17 : .21, d = i ? Math.floor(s * l) : 0, f = n ? Math.floor(s * u) : 0, p = r ? Math.floor(s * u) : 0, m = Math.max(48, s - d - f - p), h = m, g = i ? h : 0;
	i && (h += d);
	let _ = n ? h : 0;
	return n && (h += f), {
		width: e,
		height: t,
		plotLeft: 0,
		plotWidth: o,
		priceAxisWidth: a,
		timeAxisHeight: 26,
		mainTop: 0,
		mainHeight: m,
		volTop: g,
		volHeight: d,
		rsiTop: _,
		rsiHeight: f,
		macdTop: r ? h : 0,
		macdHeight: p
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
	return e >= 1e6 ? `${(e / 1e6).toFixed(2)}M` : e >= 1e3 ? `${(e / 1e3).toFixed(1)}K` : String(Math.round(e));
}
function E(e) {
	return Math.round(e) + .5;
}
var D = class {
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
		let t = this.#t, n = this.#n, r = e.activeIndicators, i = r.has("rsi14"), o = r.has("macd"), c = e.showSeparateVolume, l = S(this.#r, this.#i, i, o, c);
		t.save(), t.scale(this.#a, this.#a), t.fillStyle = n.background, t.fillRect(0, 0, l.width, l.height);
		let { range: u, bounds: d, volumeProfile: p, gaps: m, measure: h, measureDrag: g } = e.getVisibleFrameData(), _ = e.candles, v = l.plotWidth / Math.max(1, e.viewport.visibleBars), y = Math.max(1.5, Math.min(18, v * .68));
		t.font = "11px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace", this.#o(t, l, d, n), t.save(), t.beginPath(), t.rect(l.plotLeft, l.mainTop, l.plotWidth, l.mainHeight), t.clip();
		for (let r of m) {
			let i = a(r.afterIndex - 1, u.from, e.viewport.visibleBars, l.plotLeft, l.plotWidth), o = a(r.afterIndex, u.from, e.viewport.visibleBars, l.plotLeft, l.plotWidth), s = (i + o) / 2, c = Math.max(2, Math.min(14, o - i));
			if (t.fillStyle = n.gapMarkerBg, t.fillRect(s - c / 2, l.mainTop, c, l.mainHeight), t.save(), t.strokeStyle = n.gapMarkerLine, t.lineWidth = 1, t.setLineDash([3, 3]), t.beginPath(), t.moveTo(E(s), l.mainTop), t.lineTo(E(s), l.mainTop + l.mainHeight), t.stroke(), t.restore(), v >= 3) {
				let e = `gap ${r.missingBars}b`, n = t.measureText(e).width + 8;
				t.fillStyle = "#fef3c7", t.fillRect(s - n / 2, l.mainTop + 28, n, 15), t.fillStyle = "#92400e", t.fillText(e, s - n / 2 + 4, l.mainTop + 39);
			}
		}
		if (p.bins.length > 0 && p.maxBinVolume > 0) {
			let e = Math.min(96, l.plotWidth * .16);
			for (let r of p.bins) {
				let i = s(r.highPrice, d, l.mainTop, l.mainHeight), a = s(r.lowPrice, d, l.mainTop, l.mainHeight), o = Math.max(1, a - i - 1), c = r.volume / p.maxBinVolume * e;
				t.fillStyle = r.isVpoc ? "rgba(99, 91, 219, 0.28)" : n.volumeProfileBar, t.fillRect(l.plotWidth - c, i, c, o);
			}
			if (p.vpocPrice !== null) {
				let e = s(p.vpocPrice, d, l.mainTop, l.mainHeight);
				t.save(), t.strokeStyle = n.vpocColor, t.lineWidth = 1, t.setLineDash([4, 4]), t.beginPath(), t.moveTo(l.plotLeft, E(e)), t.lineTo(l.plotWidth, E(e)), t.stroke(), t.restore();
			}
		}
		if (!c && u.startIdx <= u.endIdx) {
			let r = 0;
			for (let e = u.startIdx; e <= u.endIdx; e++) _[e].volume > r && (r = _[e].volume);
			if (r > 0) {
				let i = l.mainHeight * .16, o = l.mainTop + l.mainHeight;
				for (let s = u.startIdx; s <= u.endIdx; s++) {
					let c = _[s];
					if (c.volume <= 0) continue;
					let d = a(s, u.from, e.viewport.visibleBars, l.plotLeft, l.plotWidth), f = Math.max(1, c.volume / r * i);
					t.fillStyle = c.close >= c.open ? n.volumeUp : n.volumeDown, t.fillRect(Math.round(d - y / 2), Math.round(o - f), Math.max(1, Math.round(y)), Math.round(f));
				}
			}
		}
		if (u.startIdx <= u.endIdx) for (let r = u.startIdx; r <= u.endIdx; r++) {
			let i = _[r], o = a(r, u.from, e.viewport.visibleBars, l.plotLeft, l.plotWidth), c = s(i.open, d, l.mainTop, l.mainHeight), f = s(i.close, d, l.mainTop, l.mainHeight), p = s(i.high, d, l.mainTop, l.mainHeight), m = s(i.low, d, l.mainTop, l.mainHeight), h = i.close >= i.open ? n.upColor : n.downColor;
			t.strokeStyle = h, t.lineWidth = 1, t.beginPath(), t.moveTo(E(o), Math.round(p)), t.lineTo(E(o), Math.round(m)), t.stroke();
			let g = Math.min(c, f), v = Math.max(1.5, Math.abs(f - c));
			t.fillStyle = h, t.fillRect(Math.round(o - y / 2), Math.round(g), Math.max(1, Math.round(y)), Math.round(v));
		}
		let b = e.indicatorCache;
		u.startIdx <= u.endIdx && (r.has("bb20") && (this.#s(t, _, u.startIdx, u.endIdx, u.from, e.viewport.visibleBars, l, d, (e) => b.bb20.get(e)?.upper, "rgba(107, 114, 128, 0.55)", 1), this.#s(t, _, u.startIdx, u.endIdx, u.from, e.viewport.visibleBars, l, d, (e) => b.bb20.get(e)?.middle, "rgba(107, 114, 128, 0.35)", 1), this.#s(t, _, u.startIdx, u.endIdx, u.from, e.viewport.visibleBars, l, d, (e) => b.bb20.get(e)?.lower, "rgba(107, 114, 128, 0.55)", 1)), r.has("ema20") && this.#s(t, _, u.startIdx, u.endIdx, u.from, e.viewport.visibleBars, l, d, (e) => b.ema20.get(e), "#2563eb", 1.75), r.has("ema50") && this.#s(t, _, u.startIdx, u.endIdx, u.from, e.viewport.visibleBars, l, d, (e) => b.ema50.get(e), "#f59e0b", 1.75), r.has("sma20") && this.#s(t, _, u.startIdx, u.endIdx, u.from, e.viewport.visibleBars, l, d, (e) => b.sma20.get(e), "#7c3aed", 1.5), r.has("vwap") && this.#s(t, _, u.startIdx, u.endIdx, u.from, e.viewport.visibleBars, l, d, (e) => b.vwap.get(e), "#ec4899", 1.5));
		let x = /* @__PURE__ */ new Map();
		if (u.startIdx <= u.endIdx) for (let e = u.startIdx; e <= u.endIdx; e++) x.set(_[e].time, e);
		for (let n of e.annotations) if (n.type === "horizontal_line" && typeof n.price == "number") {
			let e = s(n.price, d, l.mainTop, l.mainHeight);
			if (e >= l.mainTop && e <= l.mainTop + l.mainHeight) {
				t.save(), t.strokeStyle = n.color, t.lineWidth = 1, n.author === "agent" && t.setLineDash([4, 3]), t.beginPath(), t.moveTo(l.plotLeft, E(e)), t.lineTo(l.plotWidth, E(e)), t.stroke(), t.restore();
				let r = `${n.label} ${f(n.price, d.max - d.min)}`, i = t.measureText(r).width + 8;
				t.fillStyle = n.color, t.fillRect(l.plotWidth - i - 4, e - 9, i, 17), t.fillStyle = "#ffffff", t.fillText(r, l.plotWidth - i, e + 3);
			}
		} else if (n.type === "marker" && typeof n.time == "number") {
			let r = x.get(n.time);
			if (r !== void 0) {
				let i = _[r], o = a(r, u.from, e.viewport.visibleBars, l.plotLeft, l.plotWidth), c = n.side === "belowBar", f = s(c ? i.low : i.high, d, l.mainTop, l.mainHeight), p = c ? f + 14 : f - 14;
				t.fillStyle = n.color, t.beginPath(), n.shape === "arrowUp" ? (t.moveTo(o, p - 6), t.lineTo(o - 5, p + 3), t.lineTo(o + 5, p + 3), t.closePath(), t.fill()) : n.shape === "arrowDown" ? (t.moveTo(o, p + 6), t.lineTo(o - 5, p - 3), t.lineTo(o + 5, p - 3), t.closePath(), t.fill()) : (t.arc(o, p, 4, 0, Math.PI * 2), t.fill());
				let m = t.measureText(n.label).width;
				t.fillText(n.label, o - m / 2, c ? p + 15 : p - 9);
			}
		}
		if (h && g) {
			let r = a(g.startIndex, u.from, e.viewport.visibleBars, l.plotLeft, l.plotWidth), i = a(g.endIndex, u.from, e.viewport.visibleBars, l.plotLeft, l.plotWidth), o = s(g.startPrice, d, l.mainTop, l.mainHeight), c = s(g.endPrice, d, l.mainTop, l.mainHeight), p = Math.min(r, i), m = Math.min(o, c), _ = Math.max(2, Math.abs(i - r)), v = Math.max(2, Math.abs(c - o));
			t.fillStyle = n.measureFill, t.fillRect(p, m, _, v), t.strokeStyle = n.measureBorder, t.lineWidth = 1, t.strokeRect(E(p), E(m), Math.round(_), Math.round(v));
			let y = h.deltaPrice >= 0 ? "+" : "", b = h.atrMultiple === null ? "" : ` · ${h.atrMultiple.toFixed(1)}x ATR`, x = `${y}${f(h.deltaPrice, d.max - d.min)} (${y}${h.deltaPct.toFixed(2)}%) · ${h.barCount} bars (${h.durationLabel})${b}`, S = t.measureText(x).width + 14, C = Math.max(8, Math.min(l.plotWidth - S - 8, p)), w = m > 28 ? m - 24 : m + v + 6;
			t.fillStyle = n.crosshairLabelBg, t.fillRect(C, w, S, 20), t.fillStyle = n.crosshairLabelText, t.fillText(x, C + 7, w + 13);
		}
		if (_.length > 0) {
			let e = _[_.length - 1], r = s(e.close, d, l.mainTop, l.mainHeight);
			if (r >= l.mainTop && r <= l.mainTop + l.mainHeight) {
				let i = e.close >= e.open ? n.upColor : n.downColor;
				t.save(), t.strokeStyle = i, t.lineWidth = 1, t.setLineDash([2, 2]), t.beginPath(), t.moveTo(l.plotLeft, E(r)), t.lineTo(l.plotWidth, E(r)), t.stroke(), t.restore();
			}
		}
		if (t.restore(), _.length > 0) {
			let e = _[_.length - 1], r = s(e.close, d, l.mainTop, l.mainHeight);
			if (r >= l.mainTop && r <= l.mainTop + l.mainHeight) {
				let i = e.close >= e.open ? n.upColor : n.downColor;
				this.#m(t, l, r, f(e.close, d.max - d.min), i, "#ffffff");
			}
		}
		if (p.vpocPrice !== null) {
			let e = s(p.vpocPrice, d, l.mainTop, l.mainHeight);
			e >= l.mainTop && e <= l.mainTop + l.mainHeight && this.#m(t, l, e, `VPOC ${f(p.vpocPrice, d.max - d.min)}`, n.vpocColor, "#ffffff");
		}
		c && this.#c(t, e, l, u.startIdx, u.endIdx, u.from, y, n), i && this.#l(t, e, l, u.startIdx, u.endIdx, u.from, n), o && this.#u(t, e, l, u.startIdx, u.endIdx, u.from, n), this.#d(t, e, l, u.startIdx, u.endIdx, u.from, n);
		let C = e.crosshair;
		return C.active && C.x >= l.plotLeft && C.x <= l.plotWidth && (this.#f(t, e, l, d, n), C.hoverIndex !== null && _[C.hoverIndex] && this.#p(t, _[C.hoverIndex], C.x, C.y, l, n)), this.#h(t, e, l, n), t.restore(), l;
	}
	#o(e, t, n, r) {
		let i = d(n, 6), a = n.max - n.min;
		e.lineWidth = 1;
		for (let o of i) {
			let i = s(o, n, t.mainTop, t.mainHeight);
			i < t.mainTop + 8 || i > t.mainTop + t.mainHeight - 8 || (e.strokeStyle = r.grid, e.beginPath(), e.moveTo(t.plotLeft, E(i)), e.lineTo(t.plotWidth, E(i)), e.stroke(), e.fillStyle = r.textMuted, e.fillText(f(o, a), t.plotWidth + 8, i + 4));
		}
		e.strokeStyle = r.border, e.beginPath(), e.moveTo(E(t.plotWidth), 0), e.lineTo(E(t.plotWidth), t.height - t.timeAxisHeight), e.stroke();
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
	#c(e, t, n, r, i, o, s, c) {
		let l = n.volTop, u = n.volHeight, d = t.candles;
		e.strokeStyle = c.border, e.beginPath(), e.moveTo(0, E(l)), e.lineTo(n.width, E(l)), e.stroke();
		let f = 0;
		for (let e = r; e <= i; e++) d[e].volume > f && (f = d[e].volume);
		if (f > 0) {
			e.save(), e.beginPath(), e.rect(n.plotLeft, l, n.plotWidth, u), e.clip();
			let p = Math.max(10, u - 18), m = l + u;
			for (let l = r; l <= i; l++) {
				let r = d[l];
				if (r.volume <= 0) continue;
				let i = a(l, o, t.viewport.visibleBars, n.plotLeft, n.plotWidth), u = Math.max(1, r.volume / f * p);
				e.fillStyle = r.close >= r.open ? c.volumeUp : c.volumeDown, e.fillRect(Math.round(i - s / 2), Math.round(m - u), Math.max(1, Math.round(s)), Math.round(u));
			}
			e.restore(), e.fillStyle = c.textMuted, e.fillText(T(f), n.plotWidth + 8, l + 16);
		}
		let p = d.length > 0 ? d[d.length - 1].volume : 0;
		e.fillStyle = c.textMuted, e.fillText(`Volume  ${T(p)}`, 8, l + 14);
	}
	#l(e, t, n, r, i, o, c) {
		let l = n.rsiTop, u = n.rsiHeight, d = {
			min: 0,
			max: 100
		};
		e.strokeStyle = c.border, e.beginPath(), e.moveTo(0, E(l)), e.lineTo(n.width, E(l)), e.stroke();
		for (let t of [{
			val: 70,
			color: "rgba(224, 82, 96, 0.38)"
		}, {
			val: 30,
			color: "rgba(22, 163, 122, 0.38)"
		}]) {
			let r = s(t.val, d, l, u);
			e.save(), e.strokeStyle = t.color, e.setLineDash([3, 3]), e.beginPath(), e.moveTo(n.plotLeft, E(r)), e.lineTo(n.plotWidth, E(r)), e.stroke(), e.restore(), e.fillStyle = c.textMuted, e.fillText(String(t.val), n.plotWidth + 8, r + 3);
		}
		e.save(), e.beginPath(), e.rect(n.plotLeft, l, n.plotWidth, u), e.clip();
		let f = t.indicatorCache.rsi14, p = t.candles;
		e.strokeStyle = c.accent, e.lineWidth = 1.6, e.beginPath();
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
		e.stroke(), e.restore();
		let h = "";
		if (p.length > 0) {
			let t = f.get(p[p.length - 1].time);
			if (t !== void 0) {
				h = `  ${t.toFixed(2)}`;
				let r = s(t, d, l, u);
				this.#m(e, n, r, t.toFixed(1), c.accent, "#ffffff");
			}
		}
		e.fillStyle = c.textMuted, e.fillText(`RSI(14)${h}`, 8, l + 14);
	}
	#u(e, t, n, r, i, o, c) {
		let l = n.macdTop, u = n.macdHeight, d = t.indicatorCache.macd, f = t.candles;
		e.strokeStyle = c.border, e.beginPath(), e.moveTo(0, E(l)), e.lineTo(n.width, E(l)), e.stroke();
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
		e.save(), e.beginPath(), e.rect(n.plotLeft, l, n.plotWidth, u), e.clip(), e.strokeStyle = c.grid, e.beginPath(), e.moveTo(n.plotLeft, E(_)), e.lineTo(n.plotWidth, E(_)), e.stroke();
		let v = n.plotWidth / Math.max(1, t.viewport.visibleBars), y = Math.max(1, Math.min(12, v * .6));
		for (let c = r; c <= i; c++) {
			let r = d.get(f[c].time);
			if (!r) continue;
			let i = a(c, o, t.viewport.visibleBars, n.plotLeft, n.plotWidth), p = s(r.histogram, g, l, u);
			e.fillStyle = r.histogram >= 0 ? "rgba(22, 163, 122, 0.48)" : "rgba(224, 82, 96, 0.48)", e.fillRect(Math.round(i - y / 2), Math.round(Math.min(_, p)), Math.max(1, Math.round(y)), Math.max(1, Math.abs(Math.round(p - _))));
		}
		for (let c of [{
			pick: (e) => e.macd,
			color: "#2563eb"
		}, {
			pick: (e) => e.signal,
			color: "#f59e0b"
		}]) {
			e.strokeStyle = c.color, e.lineWidth = 1.4, e.beginPath();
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
	#d(e, t, n, r, i, o, s) {
		let c = n.height - n.timeAxisHeight;
		if (e.strokeStyle = s.border, e.beginPath(), e.moveTo(0, E(c)), e.lineTo(n.width, E(c)), e.stroke(), r > i) return;
		let l = t.candles, u = n.plotWidth / Math.max(1, t.viewport.visibleBars), d = Math.max(1, Math.ceil(76 / Math.max(.5, u)));
		e.fillStyle = s.textMuted;
		let f = -1e400;
		for (let u = r; u <= i; u += d) {
			let r = a(u, o, t.viewport.visibleBars, n.plotLeft, n.plotWidth);
			if (r < n.plotLeft + 24 || r > n.plotWidth - 24 || r - f < 76) continue;
			e.strokeStyle = s.grid, e.beginPath(), e.moveTo(E(r), n.mainTop), e.lineTo(E(r), c), e.stroke();
			let i = C(l[u].time, t.interval), d = e.measureText(i).width;
			e.fillStyle = s.textMuted, e.fillText(i, r - d / 2, c + 17), f = r;
		}
	}
	#f(e, t, n, r, i) {
		let a = t.crosshair, o = n.height - n.timeAxisHeight;
		if (e.save(), e.strokeStyle = i.crosshair, e.lineWidth = 1, e.setLineDash([3, 3]), e.beginPath(), e.moveTo(E(a.x), 0), e.lineTo(E(a.x), o), e.stroke(), a.y >= 0 && a.y <= o && (e.beginPath(), e.moveTo(n.plotLeft, E(a.y)), e.lineTo(n.plotWidth, E(a.y)), e.stroke()), e.restore(), a.y >= n.mainTop && a.y <= n.mainTop + n.mainHeight) {
			let t = r.max - r.min, o = 1 - (a.y - n.mainTop) / Math.max(1, n.mainHeight), s = r.min + o * t;
			this.#m(e, n, a.y, f(s, t), i.crosshairLabelBg, i.crosshairLabelText);
		}
		if (a.hoverIndex !== null && t.candles[a.hoverIndex]) {
			let r = w(t.candles[a.hoverIndex].time), s = e.measureText(r).width + 12, c = Math.max(2, Math.min(n.plotWidth - s - 2, a.x - s / 2));
			e.fillStyle = i.crosshairLabelBg, e.fillRect(c, o + 3, s, 19), e.fillStyle = i.crosshairLabelText, e.fillText(r, c + 6, o + 16);
		}
	}
	#p(e, t, n, r, i, a) {
		if (i.plotWidth < 260) return;
		let o = Math.abs(t.close), s = (e) => f(e, o < 10 ? .1 : 10), c = [
			{
				label: "",
				val: t.datetime,
				color: a.textMuted
			},
			{
				label: "O",
				val: s(t.open),
				color: a.tooltipText
			},
			{
				label: "H",
				val: s(t.high),
				color: a.upColor
			},
			{
				label: "L",
				val: s(t.low),
				color: a.downColor
			},
			{
				label: "C",
				val: s(t.close),
				color: a.tooltipText
			},
			{
				label: "Vol",
				val: T(t.volume),
				color: a.textMuted
			}
		], l = 18 + c.length * 14, u = n + 142 + 18 < i.plotWidth ? n + 12 : Math.max(8, n - 142 - 12), d = Math.max(28, Math.min(i.mainTop + i.mainHeight - l - 8, r - l / 2));
		e.save(), e.fillStyle = a.tooltipBg, e.strokeStyle = a.tooltipBorder, e.lineWidth = 1, e.fillRect(u, d, 142, l), e.strokeRect(E(u), E(d), 142, l);
		let p = d + 16;
		for (let t of c) t.label ? (e.fillStyle = a.textMuted, e.fillText(t.label, u + 8, p), e.fillStyle = t.color, e.fillText(t.val, u + 36, p)) : (e.fillStyle = t.color, e.fillText(t.val, u + 8, p)), p += 14;
		e.restore();
	}
	#m(e, t, n, r, i, a) {
		let o = Math.max(9, Math.min(t.height - 36, n));
		e.fillStyle = i, e.fillRect(t.plotWidth + 1, Math.round(o - 9), t.priceAxisWidth - 2, 18), e.fillStyle = a, e.fillText(r, t.plotWidth + 7, Math.round(o + 4));
	}
	#h(e, t, n, r) {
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
				text: `Vol ${T(o.volume)}`,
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
function O(e) {
	switch (e) {
		case "1min": return 60;
		case "5min": return 300;
		case "15min": return 900;
		case "1h": return 3600;
		case "1day": return 86400;
	}
}
function k(e, t) {
	let n = O(t), r = Math.floor(e);
	return r - r % n;
}
function A(e) {
	return (/* @__PURE__ */ new Date(e * 1e3)).toISOString().replace("T", " ").slice(0, 19);
}
function j(e, t, n) {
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
	let i = k(t.timestamp, n), a = e.candle;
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
				datetime: A(i),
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
function M(e, t, n = 500) {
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
var N = (e, t = 4) => {
	if (!Number.isFinite(e)) return 0;
	let n = 10 ** t;
	return Math.round(e * n) / n;
};
function P(e, t) {
	if (t <= 0 || e.length < t) return [];
	let n = [], r = 0;
	for (let i = 0; i < e.length; i++) {
		let a = e[i].close;
		if (!Number.isFinite(a)) return [];
		r += a, i >= t && (r -= e[i - t].close), i >= t - 1 && n.push({
			time: e[i].time,
			value: N(r / t)
		});
	}
	return n;
}
function F(e, t) {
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
function I(e, t) {
	return F(e, t).map((e) => ({
		time: e.time,
		value: N(e.value)
	}));
}
function L(e, t = 20, n = 2) {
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
			upper: N(o + n * c),
			middle: N(o),
			lower: N(o - n * c)
		});
	}
	return r;
}
function R(e) {
	let t = "", n = 0, r = 0, i = [];
	for (let a of e) {
		let e = (/* @__PURE__ */ new Date(a.time * 1e3)).toISOString().slice(0, 10);
		e !== t && (t = e, n = 0, r = 0);
		let o = (a.high + a.low + a.close) / 3;
		Number.isFinite(o) && Number.isFinite(a.volume) && a.volume > 0 && (n += o * a.volume, r += a.volume), r > 0 && i.push({
			time: a.time,
			value: N(n / r)
		});
	}
	return i;
}
function z(e, t = 14) {
	if (t <= 0 || e.length <= t) return [];
	let n = [], r = 0, i = 0;
	for (let n = 1; n <= t; n++) {
		let t = e[n].close - e[n - 1].close;
		t >= 0 ? r += t : i += Math.abs(t);
	}
	let a = r / t, o = i / t, s = (e, t) => e === 0 && t === 0 ? 50 : t === 0 ? 100 : N(100 - 100 / (1 + e / t), 2);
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
function B(e, t) {
	if (t <= 0 || e.length < t) return [];
	let n = 2 / (t + 1), r = [], i = 0;
	for (let n = 0; n < t; n++) i += e[n];
	let a = i / t;
	r.push(a);
	for (let i = t; i < e.length; i++) a = e[i] * n + a * (1 - n), r.push(a);
	return r;
}
function V(e, t = 12, n = 26, r = 9) {
	if (e.length < n + r - 1) return [];
	let i = F(e, t), a = F(e, n), o = new Map(a.map((e) => [e.time, e.value])), s = [];
	for (let e of i) {
		let t = o.get(e.time);
		t !== void 0 && s.push({
			time: e.time,
			value: e.value - t
		});
	}
	if (s.length < r) return [];
	let c = B(s.map((e) => e.value), r), l = s.length - c.length, u = [];
	for (let e = 0; e < c.length; e++) {
		let t = s[e + l], n = c[e];
		u.push({
			time: t.time,
			macd: N(t.value),
			signal: N(n),
			histogram: N(t.value - n)
		});
	}
	return u;
}
// src/chart-core/state.ts
function H(e) {
	let t = /* @__PURE__ */ new Map();
	for (let n of e) t.set(n.time, n.value);
	return t;
}
var U = 40, W = class {
	#e = "BTC/USD";
	#t = "1min";
	#n = [];
	#r = null;
	#i = !1;
	#a = 0;
	#o = { candle: null };
	#s = /* @__PURE__ */ new Set(["ema20", "rsi14"]);
	#c = [];
	#l = !0;
	#u = !0;
	#d = !1;
	#f = 0;
	#p = 0;
	#m = 0;
	#h = 0;
	#g = 0;
	#_ = [];
	#v = [];
	#y = null;
	#b = {
		visibleBars: 90,
		rightLogical: 95,
		priceScaleFactor: 1,
		priceOffset: 0
	};
	#x = {
		active: !1,
		x: 0,
		y: 0,
		hoverIndex: null
	};
	#S = null;
	#C = {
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
		return { ...this.#b };
	}
	get activeIndicators() {
		return new Set(this.#s);
	}
	get annotations() {
		return [...this.#c];
	}
	get showVolumeProfile() {
		return this.#l;
	}
	get showGapMarkers() {
		return this.#u;
	}
	get showSeparateVolume() {
		return this.#d;
	}
	get crosshair() {
		return { ...this.#x };
	}
	get candles() {
		return this.#n;
	}
	get indicatorCache() {
		return this.#C;
	}
	setShowVolumeProfile(e) {
		this.#l = e;
	}
	setShowGapMarkers(e) {
		this.#u = e;
	}
	setShowSeparateVolume(e) {
		this.#d = e;
	}
	setAnnotations(e) {
		this.#c = [...e];
	}
	setIndicators(e) {
		this.#s = new Set(e), this.#w();
	}
	setTimeframe(e, t) {
		this.#t = e, t && (this.#e = t.trim().toUpperCase());
	}
	recordIntegrityEvent(e, t) {
		e === "duplicate" ? this.#f += 1 : e === "out_of_order" ? this.#p += 1 : e === "missing_interval" ? this.#m += 1 : e === "delayed" ? this.#h += 1 : e === "reconnect" && (this.#g += 1);
		let n = {
			id: `evt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
			kind: e,
			message: t,
			timestamp: (/* @__PURE__ */ new Date()).toISOString()
		};
		this.#_ = [n, ...this.#_].slice(0, U);
	}
	getIntegritySummary() {
		return {
			duplicates: this.#f,
			outOfOrder: this.#p,
			missingIntervals: this.#m,
			delayed: this.#h,
			reconnects: this.#g,
			events: [...this.#_]
		};
	}
	getEventsPerSecond(e = Date.now()) {
		let t = e - 5e3;
		return this.#v = this.#v.filter((e) => e >= t), Number((this.#v.length / 5).toFixed(1));
	}
	getLastEventAt() {
		return this.#y;
	}
	setHistory(e, t, n) {
		let r = this.#e, i = this.#t, a = this.#n.length, o = a > 0 ? this.#n[0].time : null, s = this.#b.rightLogical;
		t && (this.#t = t), n?.symbol && (this.#e = n.symbol.trim().toUpperCase());
		let c = r !== this.#e || i !== this.#t;
		c && (this.#i = !1, this.#r = null, this.#a = 0);
		let l = /* @__PURE__ */ new Set(), u = [];
		for (let t of e) !t || !Number.isFinite(t.time) || !Number.isFinite(t.open) || !Number.isFinite(t.high) || !Number.isFinite(t.low) || !Number.isFinite(t.close) || t.open <= 0 || t.high <= 0 || t.low <= 0 || t.close <= 0 || l.has(t.time) || (l.add(t.time), u.push({
			time: Math.floor(t.time),
			datetime: t.datetime,
			open: t.open,
			high: Math.max(t.high, t.open, t.close),
			low: Math.min(t.low, t.open, t.close),
			close: t.close,
			volume: Number.isFinite(t.volume) && t.volume >= 0 ? t.volume : 0
		}));
		u.sort((e, t) => e.time - t.time);
		let d = u.length >= 2 ? g(u, 0, u.length - 1, this.#t) : [];
		if (this.#m = d.length, d.length > 0 && (c || a === 0)) {
			let e = d.reduce((e, t) => e + t.missingBars, 0);
			this.recordIntegrityEvent("missing_interval", `${this.#e} (${this.#t}): ${d.length} gap(s), ${e} missing bar(s) detected`), this.#m = d.length;
		}
		if (this.#i) this.#r = u;
		else if (this.#n = u, this.#o = { candle: u.length > 0 ? { ...u[u.length - 1] } : null }, this.#S = null, this.#y = (/* @__PURE__ */ new Date()).toISOString(), this.#w(), n?.preserveViewport && o !== null && u.length > a && u[0].time < o) {
			let e = u.length - a;
			this.#b.rightLogical = m(s + e, u.length, this.#b.visibleBars);
		} else n?.preserveViewport || this.fitContent();
	}
	pushTick(e) {
		let t = Date.now();
		if (this.#v.push(t), this.#y = new Date(t).toISOString(), "open" in e && "high" in e && "low" in e && "close" in e) {
			let t = e;
			if (!Number.isFinite(t.time) || !Number.isFinite(t.open) || !Number.isFinite(t.high) || !Number.isFinite(t.low) || !Number.isFinite(t.close) || t.open <= 0 || t.close <= 0) return {
				accepted: !1,
				rolledOver: !1
			};
			if (this.#i && this.#r) return this.#r = M(this.#r, t, 1e3), {
				accepted: !1,
				rolledOver: !1
			};
			let n = this.#n.length > 0 ? this.#n[this.#n.length - 1] : null;
			if (n && t.time < n.time) return this.recordIntegrityEvent("out_of_order", `Ignored out-of-order bar at ${t.datetime}`), {
				accepted: !1,
				rolledOver: !1
			};
			if (n && t.time === n.time && t.close === n.close && t.high === n.high && t.low === n.low && t.volume === n.volume) return this.recordIntegrityEvent("duplicate", `Skipped identical candle update (${t.close})`), {
				accepted: !1,
				rolledOver: !1
			};
			let r = !!(n && t.time > n.time);
			return this.#n = M(this.#n, t, 1e3), this.#o = { candle: { ...this.#n[this.#n.length - 1] } }, r && this.#b.rightLogical >= this.#n.length - 3 && (this.#b.rightLogical += 1), this.#T(), {
				accepted: !0,
				rolledOver: r
			};
		}
		let n = e, r = j(this.#o, n, this.#t);
		return r.ignored || !r.state.candle ? (r.reason === "duplicate" ? this.recordIntegrityEvent("duplicate", `Deduplicated repeated tick (${n.price})`) : r.reason === "out_of_order" && this.recordIntegrityEvent("out_of_order", `Rejected out-of-order tick (${n.timestamp})`), {
			accepted: !1,
			rolledOver: !1
		}) : (this.#o = r.state, this.#i && this.#r ? (this.#r = M(this.#r, r.state.candle, 1e3), {
			accepted: !1,
			rolledOver: !1
		}) : (this.#n = M(this.#n, r.state.candle, 1e3), r.rolledOver && this.#b.rightLogical >= this.#n.length - 3 && (this.#b.rightLogical += 1), this.#T(), {
			accepted: !0,
			rolledOver: r.rolledOver
		}));
	}
	enterReplay(e) {
		let t = this.#i ? this.#r ?? this.#n : this.#n;
		if (t.length < 2) return;
		this.#r = [...t], this.#i = !0;
		let n = Math.max(10, Math.floor(t.length * .4)), r = e === void 0 ? Math.min(t.length - 1, n) : Math.max(1, Math.min(t.length - 1, e));
		this.seekReplay(r);
	}
	seekReplay(e) {
		if (!this.#i || !this.#r || this.#r.length === 0) return;
		let t = Math.max(1, Math.min(this.#r.length - 1, e));
		this.#a = t, this.#n = this.#r.slice(0, t + 1), this.#w(), this.fitContent();
	}
	stepReplay(e) {
		if (!this.#i || !this.#r) return !1;
		let t = this.#a + e;
		return t >= this.#r.length ? !1 : (this.seekReplay(t), !0);
	}
	exitReplay() {
		if (!this.#i) return;
		let e = this.#r ?? this.#n;
		this.#i = !1, this.#r = null, this.#a = 0, this.#n = e, this.#o = { candle: e.length > 0 ? { ...e[e.length - 1] } : null }, this.#w(), this.fitContent();
	}
	getReplayState() {
		let e = this.#i ? this.#r ?? this.#n : this.#n, t = this.#n.length > 0 ? this.#n[this.#n.length - 1] : null;
		return {
			active: this.#i,
			index: this.#i ? this.#a : Math.max(0, e.length - 1),
			total: e.length,
			currentTime: t?.time ?? null,
			currentDatetime: t?.datetime ?? null
		};
	}
	fitContent() {
		let e = this.#n.length, t = Math.max(8, Math.min(800, e > 0 ? e + 5 : 90));
		this.#b = {
			visibleBars: t,
			rightLogical: e > 0 ? e - 1 + 5 : t,
			priceScaleFactor: 1,
			priceOffset: 0
		};
	}
	resetPriceScale() {
		this.#b.priceScaleFactor = 1, this.#b.priceOffset = 0;
	}
	panByPixels(e, t) {
		if (t <= 0 || this.#n.length === 0) return;
		let n = e / t * this.#b.visibleBars;
		this.#b.rightLogical = m(this.#b.rightLogical - n, this.#n.length, this.#b.visibleBars);
	}
	panPriceByPixels(e, t, n) {
		if (t <= 0) return;
		let r = n.max - n.min, i = e / t * r;
		this.#b.priceOffset += i;
	}
	zoomAtRatio(e, t) {
		this.#b = p(this.#b, this.#n.length, e, t);
	}
	scalePriceAxis(e) {
		let t = Math.exp(e * .006);
		this.#b.priceScaleFactor = Math.max(.2, Math.min(5, this.#b.priceScaleFactor * t));
	}
	setCrosshair(e, t, n) {
		this.#x = {
			active: !0,
			x: e,
			y: t,
			hoverIndex: n !== null && n >= 0 && n < this.#n.length ? n : null
		};
	}
	clearCrosshair() {
		this.#x = {
			active: !1,
			x: 0,
			y: 0,
			hoverIndex: null
		};
	}
	startMeasure(e, t) {
		if (this.#n.length === 0) return;
		let n = Math.max(0, Math.min(this.#n.length - 1, e));
		this.#S = {
			active: !0,
			startIndex: n,
			startPrice: t,
			endIndex: n,
			endPrice: t
		};
	}
	updateMeasure(e, t) {
		this.#S && this.#n.length !== 0 && (this.#S.endIndex = Math.max(0, Math.min(this.#n.length - 1, e)), this.#S.endPrice = t);
	}
	finishMeasure() {
		this.#S && (this.#S.active = !1);
	}
	clearMeasure() {
		this.#S = null;
	}
	getVisibleRange() {
		return i(this.#n.length, this.#b);
	}
	getVisibleFrameData() {
		let e = this.getVisibleRange(), t = [];
		if (e.startIdx <= e.endIdx) for (let n = e.startIdx; n <= e.endIdx; n++) {
			let e = this.#n[n].time;
			if (this.#s.has("ema20")) {
				let n = this.#C.ema20.get(e);
				n !== void 0 && t.push(n);
			}
			if (this.#s.has("ema50")) {
				let n = this.#C.ema50.get(e);
				n !== void 0 && t.push(n);
			}
			if (this.#s.has("sma20")) {
				let n = this.#C.sma20.get(e);
				n !== void 0 && t.push(n);
			}
			if (this.#s.has("vwap")) {
				let n = this.#C.vwap.get(e);
				n !== void 0 && t.push(n);
			}
			if (this.#s.has("bb20")) {
				let n = this.#C.bb20.get(e);
				n && t.push(n.upper, n.lower);
			}
		}
		let n = l(this.#n, e.startIdx, e.endIdx, t, this.#b);
		return {
			range: e,
			bounds: n,
			volumeProfile: this.#l ? h(this.#n, e.startIdx, e.endIdx, n, 22) : {
				bins: [],
				vpocPrice: null,
				maxBinVolume: 0
			},
			gaps: this.#u ? g(this.#n, e.startIdx, e.endIdx, this.#t) : [],
			measure: this.#S ? y(this.#n, this.#S.startIndex, this.#S.endIndex, this.#S.startPrice, this.#S.endPrice) : null,
			measureDrag: this.#S ? { ...this.#S } : null
		};
	}
	getSnapshot() {
		let e = this.getVisibleFrameData(), t = this.#n.length > 0 ? { ...this.#n[this.#n.length - 1] } : null, n = this.#x.hoverIndex !== null && this.#n[this.#x.hoverIndex] ? { ...this.#n[this.#x.hoverIndex] } : null;
		return {
			symbol: this.#e,
			interval: this.#t,
			totalBars: this.#n.length,
			visibleRange: e.range,
			priceBounds: e.bounds,
			latestCandle: t,
			hoveredCandle: n,
			activeIndicators: Array.from(this.#s),
			gapCount: e.gaps.length,
			vpocPrice: e.volumeProfile.vpocPrice,
			measure: e.measure,
			replay: this.getReplayState()
		};
	}
	#w() {
		let e = this.#n;
		this.#C = {
			ema20: this.#s.has("ema20") ? H(I(e, 20)) : /* @__PURE__ */ new Map(),
			ema50: this.#s.has("ema50") ? H(I(e, 50)) : /* @__PURE__ */ new Map(),
			sma20: this.#s.has("sma20") ? H(P(e, 20)) : /* @__PURE__ */ new Map(),
			vwap: this.#s.has("vwap") ? H(R(e)) : /* @__PURE__ */ new Map(),
			bb20: this.#s.has("bb20") ? new Map(L(e, 20, 2).map((e) => [e.time, e])) : /* @__PURE__ */ new Map(),
			rsi14: this.#s.has("rsi14") ? H(z(e, 14)) : /* @__PURE__ */ new Map(),
			macd: this.#s.has("macd") ? new Map(V(e, 12, 26, 9).map((e) => [e.time, e])) : /* @__PURE__ */ new Map()
		};
	}
	#T() {
		let e = this.#n;
		if (e.length !== 0) {
			if (this.#s.has("ema20")) {
				let t = I(e, 20);
				t.length && this.#C.ema20.set(t[t.length - 1].time, t[t.length - 1].value);
			}
			if (this.#s.has("ema50")) {
				let t = I(e, 50);
				t.length && this.#C.ema50.set(t[t.length - 1].time, t[t.length - 1].value);
			}
			if (this.#s.has("sma20")) {
				let t = P(e.slice(-25), 20);
				t.length && this.#C.sma20.set(t[t.length - 1].time, t[t.length - 1].value);
			}
			if (this.#s.has("vwap")) {
				let t = R(e);
				t.length && this.#C.vwap.set(t[t.length - 1].time, t[t.length - 1].value);
			}
			if (this.#s.has("bb20")) {
				let t = L(e.slice(-25), 20, 2);
				t.length && this.#C.bb20.set(t[t.length - 1].time, t[t.length - 1]);
			}
			if (this.#s.has("rsi14")) {
				let t = z(e, 14);
				t.length && this.#C.rsi14.set(t[t.length - 1].time, t[t.length - 1].value);
			}
			if (this.#s.has("macd")) {
				let t = V(e, 12, 26, 9);
				t.length && this.#C.macd.set(t[t.length - 1].time, t[t.length - 1]);
			}
		}
	}
};
// src/chart-core/index.ts
function G(e, t = {}) {
	let n = new W();
	t.interval ? n.setTimeframe(t.interval, t.symbol) : t.symbol && n.setTimeframe("1min", t.symbol), t.showVolumeProfile !== void 0 && n.setShowVolumeProfile(t.showVolumeProfile), t.showGapMarkers !== void 0 && n.setShowGapMarkers(t.showGapMarkers), t.showSeparateVolume !== void 0 && n.setShowSeparateVolume(t.showSeparateVolume);
	let r = document.createElement("canvas");
	r.style.display = "block", r.style.width = "100%", r.style.height = "100%", r.style.touchAction = "none", r.style.userSelect = "none", e.appendChild(r);
	let i = new D(r, t.theme), a = /* @__PURE__ */ new Set();
	t.onVisibleRangeChange && a.add(t.onVisibleRangeChange);
	let s = !1, l = null, u = !1, d = [], f = 0, p = "none", m = 0, h = 0, g = null, _ = () => {
		let e = n.getVisibleRange();
		for (let t of a) try {
			t(e);
		} catch {}
	}, v = () => {
		s || (u = !0, l === null && (l = requestAnimationFrame(() => {
			if (l = null, s || !u) return;
			u = !1;
			let e = typeof performance < "u" ? performance.now() : Date.now();
			d = d.filter((t) => e - t <= 1e3), d.push(e), f = d.length, i.render(n);
		})));
	}, y = () => S(i.width || e.clientWidth || 600, i.height || e.clientHeight || 400, n.activeIndicators.has("rsi14"), n.activeIndicators.has("macd"), n.showSeparateVolume), b = (t, n) => {
		if (s) return;
		let r = t ?? e.clientWidth, a = n ?? e.clientHeight;
		if (r <= 0 || a <= 0) return;
		let o = typeof window < "u" && window.devicePixelRatio || 1;
		i.resize(r, a, o), v();
	};
	b();
	let x = null;
	typeof ResizeObserver < "u" && (x = new ResizeObserver((e) => {
		for (let t of e) b(t.contentRect.width, t.contentRect.height);
	}), x.observe(e));
	let C = (e, t) => {
		let n = r.getBoundingClientRect();
		return {
			x: e - n.left,
			y: t - n.top
		};
	}, w = (e) => {
		if (s) return;
		let { x: t, y: i } = C(e.clientX, e.clientY), a = y();
		if (m = t, h = i, e.shiftKey && t <= a.plotWidth && i <= a.mainHeight) {
			p = "measure";
			let s = n.getVisibleFrameData(), l = Math.round(o(t, s.range.from, n.viewport.visibleBars, a.plotLeft, a.plotWidth)), u = c(i, s.bounds, a.mainTop, a.mainHeight);
			n.startMeasure(l, u), r.setPointerCapture?.(e.pointerId), v();
		} else !e.shiftKey && n.getVisibleFrameData().measureDrag && n.clearMeasure(), p = t > a.plotWidth && i < a.height - a.timeAxisHeight ? "price_scale" : i >= a.height - a.timeAxisHeight ? "time_scale" : "pan", r.setPointerCapture?.(e.pointerId);
	}, T = (e) => {
		if (s) return;
		let { x: t, y: r } = C(e.clientX, e.clientY), i = y(), a = n.getVisibleFrameData();
		if (p === "pan") {
			let e = t - m, o = r - h;
			n.panByPixels(e, i.plotWidth), n.viewport.priceScaleFactor !== 1 && n.panPriceByPixels(o, i.mainHeight, a.bounds), m = t, h = r, _(), v();
			return;
		}
		if (p === "price_scale") {
			let e = r - h;
			n.scalePriceAxis(e), h = r, v();
			return;
		}
		if (p === "time_scale") {
			let e = t - m, r = Math.exp(-e * .008);
			n.zoomAtRatio(r, .5), m = t, _(), v();
			return;
		}
		if (p === "measure") {
			let e = Math.round(o(t, a.range.from, n.viewport.visibleBars, i.plotLeft, i.plotWidth)), s = c(r, a.bounds, i.mainTop, i.mainHeight);
			n.updateMeasure(e, s), v();
			return;
		}
		let l = o(t, a.range.from, n.viewport.visibleBars, i.plotLeft, i.plotWidth), u = Math.round(l);
		n.setCrosshair(t, r, u), v();
	}, E = (e) => {
		p === "measure" && (n.finishMeasure(), v()), p = "none", r.hasPointerCapture?.(e.pointerId) && r.releasePointerCapture(e.pointerId);
	}, O = () => {
		p === "none" && (n.clearCrosshair(), v());
	}, k = (e) => {
		let { x: t } = C(e.clientX, e.clientY);
		t > y().plotWidth ? n.resetPriceScale() : (n.clearMeasure(), n.fitContent(), _()), v();
	}, A = (e) => {
		if (s) return;
		e.preventDefault(), e.stopPropagation();
		let { x: t } = C(e.clientX, e.clientY), r = y(), i = Math.max(0, Math.min(1, t / Math.max(1, r.plotWidth)));
		if (!e.ctrlKey && Math.abs(e.deltaX) > Math.abs(e.deltaY) && e.deltaX !== 0) {
			n.panByPixels(-e.deltaX, r.plotWidth), _(), v();
			return;
		}
		let a = e.ctrlKey ? .015 : .0022, o = Math.max(-80, Math.min(80, e.deltaY)), c = Math.exp(o * a);
		n.zoomAtRatio(c, i), _(), v();
	}, j = (e) => {
		if (e.touches.length === 2) {
			let t = e.touches[0].clientX - e.touches[1].clientX, n = e.touches[0].clientY - e.touches[1].clientY;
			g = Math.hypot(t, n);
		}
	}, M = (e) => {
		if (e.touches.length === 2 && g && g > 0) {
			e.preventDefault();
			let t = e.touches[0].clientX - e.touches[1].clientX, r = e.touches[0].clientY - e.touches[1].clientY, i = Math.hypot(t, r);
			if (i > 0) {
				let t = (e.touches[0].clientX + e.touches[1].clientX) / 2, { x: r } = C(t, 0), a = y(), o = Math.max(0, Math.min(1, r / Math.max(1, a.plotWidth))), s = g / i;
				n.zoomAtRatio(s, o), g = i, _(), v();
			}
		}
	}, N = (e) => {
		e.touches.length < 2 && (g = null);
	};
	return r.addEventListener("pointerdown", w), r.addEventListener("pointermove", T), r.addEventListener("pointerup", E), r.addEventListener("pointercancel", E), r.addEventListener("pointerleave", O), r.addEventListener("dblclick", k), r.addEventListener("wheel", A, { passive: !1 }), r.addEventListener("touchstart", j, { passive: !0 }), r.addEventListener("touchmove", M, { passive: !1 }), r.addEventListener("touchend", N), {
		setHistory(e, t, r) {
			s || (n.setHistory(e, t, r), _(), v());
		},
		pushTick(e) {
			s || n.pushTick(e).accepted && v();
		},
		setTimeframe(e, t) {
			s || (n.setTimeframe(e, t), v());
		},
		setIndicators(e) {
			s || (n.setIndicators(e), v());
		},
		setAnnotations(e) {
			s || (n.setAnnotations(e), v());
		},
		setShowVolumeProfile(e) {
			s || (n.setShowVolumeProfile(e), v());
		},
		setShowGapMarkers(e) {
			s || (n.setShowGapMarkers(e), v());
		},
		setShowSeparateVolume(e) {
			s || (n.setShowSeparateVolume(e), v());
		},
		setTheme(e) {
			s || (i.setTheme(e), v());
		},
		fitContent() {
			s || (n.fitContent(), _(), v());
		},
		resetPriceScale() {
			s || (n.resetPriceScale(), v());
		},
		resize(e, t) {
			b(e, t);
		},
		enterReplay(e) {
			s || (n.enterReplay(e), _(), v());
		},
		seekReplay(e) {
			s || (n.seekReplay(e), _(), v());
		},
		stepReplay(e) {
			if (s) return !1;
			let t = n.stepReplay(e);
			return t && (_(), v()), t;
		},
		exitReplay() {
			s || (n.exitReplay(), _(), v());
		},
		getReplayState() {
			return n.getReplayState();
		},
		recordIntegrityEvent(e, t) {
			s || n.recordIntegrityEvent(e, t);
		},
		getTelemetry() {
			let e = (typeof performance < "u" ? performance : void 0)?.memory?.usedJSHeapSize, t = typeof e == "number" && Number.isFinite(e) ? Number((e / 1048576).toFixed(1)) : null;
			return {
				fps: f,
				eventsPerSec: n.getEventsPerSecond(),
				lastEventAt: n.getLastEventAt(),
				memoryMb: t,
				integrity: n.getIntegritySummary()
			};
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
			s || (s = !0, l !== null && (cancelAnimationFrame(l), l = null), x?.disconnect(), x = null, a.clear(), r.removeEventListener("pointerdown", w), r.removeEventListener("pointermove", T), r.removeEventListener("pointerup", E), r.removeEventListener("pointercancel", E), r.removeEventListener("pointerleave", O), r.removeEventListener("dblclick", k), r.removeEventListener("wheel", A), r.removeEventListener("touchstart", j), r.removeEventListener("touchmove", M), r.removeEventListener("touchend", N), r.remove());
		}
	};
}
export { W as ChartStateModel, x as DEFAULT_DARK_THEME, b as DEFAULT_LIGHT_THEME, n as DEFAULT_RIGHT_OFFSET_BARS, t as MAX_VISIBLE_BARS, e as MIN_VISIBLE_BARS, m as clampRightLogical, _ as computeATR, y as computeRangeMeasurement, l as computeVisiblePriceBounds, h as computeVolumeProfile, p as computeZoomedViewport, G as createChart, g as detectMissingIntervals, f as formatChartPrice, v as formatDurationSeconds, d as generatePriceTicks, i as getVisibleLogicalRange, a as indexToX, r as intervalSeconds, u as niceTickStep, s as priceToY, o as xToFloatIndex, c as yToPrice };
