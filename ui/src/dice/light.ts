// The programs for the graphics card. The first one follows rays of light backwards: from the eye to the dice, off them or through them, to the lantern.

const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler3D;
`;
/** 'uFar': points whose depth lies further back than this are passed over. */
export const FULL = `${HEAD}uniform float uFar;
void main () { vec2 p = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.); gl_Position = vec4(p, uFar, 1.); }`;

/** What stands in the tray, and where a ray meets it. */
const SCENE = `
uniform sampler2D uPlanes, uDice;
uniform int uCount;
uniform vec3 uLow, uHigh; // the box all dice lie in
uniform vec2 uTray;
const float RIM = .75, TALL = 1.05;
vec3 spin (vec4 q, vec3 v) { return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }

struct Die { vec3 at; vec4 q; int kind, faces; float dim, id; };
Die die (int i, vec3 at) { vec4 e = texelFetch(uDice, ivec2(i, 4), 0); return Die(at, texelFetch(uDice, ivec2(i, 2), 0), int(e.x), int(e.y), e.z, e.w); }
/** Whether a ray comes near any die at all. Most don't, and needn't ask each of them. */
bool close (vec3 o, vec3 d, float far) { vec3 i = 1. / d, a = (uLow - o) * i, b = (uHigh - o) * i, lo = min(a, b), hi = max(a, b); float n = max(max(lo.x, lo.y), lo.z), f = min(min(hi.x, hi.y), hi.z); return f > max(n, 0.) && n < far; }
/** Where a ray enters and leaves a die, in the die's own coordinates. */
bool through (int kind, int faces, vec3 o, vec3 d, out float tn, out float tf, out int fn, out int ff) {
	tn = -1e9; tf = 1e9; fn = 0; ff = 0;
	for (int f = 0; f < 20; f++) {
		if (f >= faces) break;
		vec4 p = texelFetch(uPlanes, ivec2(f * 3, kind), 0);
		float n = dot(p.xyz, d), t = p.w - dot(p.xyz, o);
		if (abs(n) < 1e-7) { if (t < 0.) return false; continue; }
		t /= n;
		if (n < 0.) { if (t > tn) { tn = t; fn = f; } } else if (t < tf) { tf = t; ff = f; }
		if (tn > tf) return false;
	}
	return true;
}

/** The wooden rim of the tray: a frame of four beams with rounded shoulders. */
float beams (vec3 o, vec3 d, float far, out vec3 n) {
	float best = far;
	vec3 inv = 1. / d;
	for (int i = 0; i < 4; i++) {
		float s = (i & 1) == 0 ? 1. : -1.;
		vec3 c = i < 2 ? vec3(s * (uTray.x + RIM * .5), TALL * .5 - .3, 0.) : vec3(0., TALL * .5 - .3, s * (uTray.y + RIM * .5));
		vec3 h = i < 2 ? vec3(RIM * .5, TALL * .5 + .3, uTray.y + RIM) : vec3(uTray.x + RIM, TALL * .5 + .3, RIM * .5);
		vec3 a = (c - h - o) * inv, b = (c + h - o) * inv, lo = min(a, b), hi = max(a, b);
		float tn = max(max(lo.x, lo.y), lo.z), tf = min(min(hi.x, hi.y), hi.z);
		if (tn < tf && tn > 1e-3 && tn < best) {
			best = tn;
			vec3 p = (o + d * tn - c) / h;
			n = tn == lo.x ? vec3(sign(p.x), 0., 0.) : tn == lo.y ? vec3(0., sign(p.y), 0.) : vec3(0., 0., sign(p.z));
			vec3 q = o + d * tn - c, e = h - abs(q);
			float w = .28;
			vec3 k = clamp(1. - e / w, 0., 1.);
			n = normalize(n + vec3(i < 2 ? sign(q.x) * k.x : 0., sign(q.y) * k.y, i < 2 ? 0. : sign(q.z) * k.z) * .9);
		}
	}
	return best;
}
`;

/** The way of a ray. With SEE it ends where it first meets something. */
const PATH = `
uniform sampler2D uInk, uWood;
uniform sampler3D uCloud;
uniform ivec2 uSize;
uniform int uFrame, uDeep;
uniform vec3 uEye, uRight, uUp, uFront;
uniform float uMost;
uniform float uTexel;
uniform vec4 uLamp;
uniform vec3 uA, uB, uInkCol, uGlow, uFelt;
uniform vec4 uMat;   // metal, roughness, pattern, glitter
uniform vec4 uIn;    // clear, depth, milk, how metallic the ink is
uniform float uInkRough;

const float PI = 3.14159265;
/** The first sixteen numbers of a ray aren't left to chance. From point to point they go on in steps (the first two numbers) that spread evenly over any small patch, so neighbours look in different directions and together see nearly everything. The third is new for every ray. */
uniform vec3 uEven[16];
uint seed; int nth = 99;
float rnd () {
	if (nth < 16) { vec3 e = uEven[nth]; nth++; return fract(dot(gl_FragCoord.xy, e.xy) + e.z); }
	seed = seed * 747796405u + 2891336453u; uint w = ((seed >> ((seed >> 28u) + 4u)) ^ seed) * 277803737u; w = (w >> 22u) ^ w; return float(w) / 4294967296.;
}
vec2 rnd2 () { return vec2(rnd(), rnd()); }
float hash (vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
/** Three independent clouds and, in the last number, plain soft noise. */
vec4 cloud (vec3 p) { return textureLod(uCloud, p * .125, 0.); }
/** The same for fine patterns: no finer than points can show, or it would look like grain. */
vec4 cloth (vec3 p) { return textureLod(uCloud, p * .125, max(0., log2(uTexel) + .7)); }
void basis (vec3 n, out vec3 t, out vec3 b) { float s = n.z >= 0. ? 1. : -1., a = -1. / (s + n.z), c = n.x * n.y * a; t = vec3(1. + s * n.x * n.x * a, s * c, -s * n.x); b = vec3(c, s + n.y * n.y * a, -n.y); }
vec3 around (vec3 n) { vec2 r = rnd2(); float p = 2. * PI * r.x, s = sqrt(r.y); vec3 t, b; basis(n, t, b); return normalize(t * (cos(p) * s) + b * (sin(p) * s) + n * sqrt(max(0., 1. - r.y))); }
/** A mirror that is slightly rough: the little facets that can be seen from this side. 'r' picks one of them. */
vec3 facet (vec3 v, vec3 n, float rough, vec2 r) {
	float a = max(rough * rough, .0015);
	vec3 t, b; basis(n, t, b);
	vec3 l = normalize(vec3(a * dot(v, t), a * dot(v, b), max(dot(v, n), .001)));
	float p = 2. * PI * r.x, z = (1. - r.y) * (1. + l.z) - l.z, s = sqrt(clamp(1. - z * z, 0., 1.));
	vec3 h = vec3(s * cos(p), s * sin(p), z) + l;
	return normalize(t * (a * h.x) + b * (a * h.y) + n * max(h.z, 1e-4));
}
vec3 facet (vec3 v, vec3 n, float rough) { return facet(v, n, rough, rnd2()); }
float fresnel (float c, float f0) { return f0 + (1. - f0) * pow(clamp(1. - c, 0., 1.), 5.); }

/** The material at a point inside or on a die. "edge": how much of a glowing crack is here. */
vec3 mixture (vec3 p, float id, out float edge) {
	vec3 q = p + id * 17.31, c = uA;
	int kind = int(uMat.z);
	edge = 0.;
	vec4 one = cloud(q * (kind == 4 ? 2.2 : .9)), two = cloud((kind == 5 ? q * vec3(5., 1.3, 5.) : q * 1.15) + (kind == 1 ? 2.4 : kind == 5 ? 0. : 1.2) * one.xyz);
	if (kind == 1) c = mix(uA, uB, smoothstep(.42, .6, two.x));
	else if (kind == 2) c = mix(uB, uA, smoothstep(0., .13, abs(two.x - .5))) * (.8 + .5 * one.w);
	else if (kind == 3) { edge = smoothstep(.013, .002, abs(two.x - .5)) * smoothstep(.45, .6, one.w); c = mix(uA, uB, two.w); }
	else if (kind == 4) c = mix(uA, uB, .38 * smoothstep(.45, .7, one.x));
	else if (kind == 5) c = mix(uA, uB, .55 * smoothstep(.45, .7, two.x) + .25 * smoothstep(.62, .7, one.w));
	return c;
}

/** What is seen where there is nothing: a dark room with a fire on the left, a window at the back, candles around. */
vec3 room (vec3 d, bool mirror) {
	float up = d.y * .5 + .5;
	vec3 c = mix(vec3(.018, .011, .007), vec3(.105, .066, .038), up * up);
	if (!mirror) return c * 1.25 + vec3(.028, .032, .045) * max(0., -d.z) + vec3(.06, .026, .008) * max(0., -d.x);
	float a = atan(d.x, -d.z);
	// The window: four panes of cold evening light
	vec2 w = vec2((a - .55) / .3, (d.y - .5) / .22);
	if (abs(w.x) < 1. && abs(w.y) < 1.) { vec2 g = abs(abs(w) - .0); float bar = step(.07, g.x) * step(.07, g.y); c += vec3(.55, .72, 1.05) * 1.5 * bar * smoothstep(1., .9, max(g.x, g.y)); }
	// The fire
	vec2 f = vec2((a + 1.55) / .55, (d.y - .16) / .2);
	c += vec3(2.7, 1.02, .24) * exp(-dot(f, f) * 1.6);
	// Candles
	for (int i = 0; i < 5; i++) { float k = float(i); vec2 q = vec2(sin(a * .5 - (1.1 + k * .47)) * 2., d.y - .28 - .07 * sin(k * 2.4)); q.y *= .55; c += vec3(3.4, 2.1, .95) * exp(-dot(q, q) * 420.); }
	return c;
}
vec3 lampColor () { return vec3(1., .77, .5) * uLamp.w; }
float lampSize () { return uLamp.y * .2; }
const float SHINE = 12.;
vec3 sky (vec3 o, vec3 d, bool mirror, bool lamp) {
	vec3 c = room(d, mirror);
	if (lamp && d.y > 0.) { float t = (uLamp.y - o.y) / d.y; vec2 p = o.xz + d.xz * t - uLamp.xz; float r = length(p) / lampSize(); if (r < 1.) c += lampColor() * SHINE * smoothstep(1., .8, r) * (.75 + .25 * step(.12, abs(p.x / lampSize()))); }
	return c;
}
/** How much light of the lantern gets to a place. Clear dice let some of it through and colour it. */
vec3 passes (vec3 o, vec3 d, float far) {
	vec3 n; if (beams(o, d, far, n) < far) return vec3(0.);
	vec3 c = vec3(1.);
	if (!close(o, d, far)) return c;
	for (int i = 0; i < uCount; i++) {
		vec4 a = texelFetch(uDice, ivec2(i, 0), 0);
		vec3 at = a.xyz, oc = o - at;
		float b = dot(oc, d), h = b * b - dot(oc, oc) + a.w * a.w;
		if (h < 0. || -b + sqrt(h) < 0.) continue;
		Die x = die(i, at);
		vec4 q = vec4(-x.q.xyz, x.q.w);
		float tn, tf; int fn, ff;
		if (!through(x.kind, x.faces, spin(q, oc), spin(q, d), tn, tf, fn, ff) || tf < 2e-3 || tn > far) continue;
		if (uIn.x < .01) return vec3(0.);
		float l = tf - max(tn, 0.);
		c *= mix(vec3(1.), pow(max(uA, vec3(.02)), vec3(l / uIn.y)) * exp(-l * uIn.z * 1.6), uIn.x) * (tn > 0. ? .78 * uIn.x + .1 : .95);
	}
	return c;
}
/** How a slightly rough mirror throws the lantern's light towards the eye. 't': towards the lantern, 'v': towards the eye. */
float gleam (vec3 n, vec3 v, vec3 t, float rough) {
	vec3 h = normalize(v + t); float a = max(rough * rough, .0015); a *= a;
	float nh = max(0., dot(n, h)), nv = max(.02, dot(n, v)), nl = max(0., dot(n, t)), k = nh * nh * (a - 1.) + 1.;
	float g = nl * sqrt(nv * nv * (1. - a) + a) + nv * sqrt(nl * nl * (1. - a) + a);
	return a / (PI * k * k) * .5 / max(g, 1e-4);
}
vec3 lit (vec3 o, vec3 n, out vec3 to) {
	vec2 r = rnd2(); float a = 2. * PI * r.x, s = sqrt(r.y) * lampSize();
	to = vec3(uLamp.x + cos(a) * s, uLamp.y, uLamp.z + sin(a) * s) - o;
	float l = length(to); to /= l;
	float c = n == vec3(0.) ? .55 : dot(n, to);
	if (c <= 0.) return vec3(0.);
	return lampColor() * passes(o + n * .003, to, l) * c * to.y * SHINE * lampSize() * lampSize() / (l * l);
}

/** Whether a die stands between a place and any part of the lantern. */
bool shadowed (vec3 p) {
	vec3 to = uLamp.xyz - p; float l = length(to); to /= l;
	for (int i = 0; i < uCount; i++) { vec4 e = texelFetch(uDice, ivec2(i, 0), 0); vec3 oc = e.xyz - p; float along = dot(oc, to); if (along > 0. && length(oc - to * along) < e.w + lampSize() * along / l * 1.03) return true; }
	return false;
}
/** How much the first place shines by itself: glowing engravings, or flakes under the surface. */
float own = 0.;
/** What the first ray found on cloth or rim: which way it faces, its colour, and how much the rim mirrors. */
vec3 rimN, rimCol; float rimFr;
/** How much light of the lantern gets to a place on the cloth or the rim. One ray would only say yes or no, so this looks at twelve parts of the lantern, evenly spread. */
vec3 shade (vec3 p) {
	vec3 to = uLamp.xyz - p, c = vec3(1.); float size = lampSize(), l = length(to), turn = 2. * PI * rnd(), off = rnd(); to /= l;
	// The rim only reaches places close to it
	float up = max(0., TALL - p.y) / (uLamp.y - p.y); vec2 a = abs(mix(p.xz, uLamp.xz, up)) + size * up;
	if (a.x > uTray.x || a.y > uTray.y) {
		float s = 0.; vec3 n;
		for (int k = 0; k < 12; k++) { float r = sqrt((float(k) + off) / 12.) * size, w = float(k) * 2.39996 + turn; vec3 d = uLamp.xyz + vec3(cos(w) * r, 0., sin(w) * r) - p; float far = length(d); if (beams(p, d / far, far, n) >= far) s += 1.; }
		c *= s / 12.;
	}
	for (int i = 0; i < uCount; i++) {
		vec4 e = texelFetch(uDice, ivec2(i, 0), 0); vec3 oc = e.xyz - p; float along = dot(oc, to);
		if (along > 0. && length(oc - to * along) < e.w + size * along / l * 1.03) {
			Die x = die(i, e.xyz); vec4 q = vec4(-x.q.xyz, x.q.w);
			vec3 lo = spin(q, -oc), mid = spin(q, uLamp.xyz - p), ax = spin(q, vec3(size, 0., 0.)), az = spin(q, vec3(0., 0., size)), sum = vec3(0.);
			for (int k = 0; k < 12; k++) {
				float r = sqrt((float(k) + off) / 12.), w = float(k) * 2.39996 + turn, tn, tf; int fn, ff; vec3 d = mid + ax * (cos(w) * r) + az * (sin(w) * r);
				if (!through(x.kind, x.faces, lo, d, tn, tf, fn, ff) || tf < 0.) sum += 1.;
				else if (uIn.x >= .01) { float s = (tf - max(tn, 0.)) * l; sum += mix(vec3(1.), pow(max(uA, vec3(.02)), vec3(s / uIn.y)) * exp(-s * uIn.z * 1.6), uIn.x) * (.78 * uIn.x + .1); }
			}
			c *= sum / 12.;
		}
	}
	return lampColor() * c * to.y * SHINE * size * size / (l * l);
}

/** How near glowing dice are to a place: the part of its sky they take up. */
float near (vec3 p) { float s = 0.; for (int i = 0; i < uCount; i++) { vec4 e = texelFetch(uDice, ivec2(i, 0), 0); vec3 to = e.xyz - p; s += e.w * e.w / dot(to, to); } return s; }
/** The light of glowing dice on cloth and rim. A ray sent anywhere would seldom find the thin lines, and make a spark when it does. So one die is picked, the nearer the likelier, and a spot of it looked at. */
vec3 embers (vec3 p, vec3 n) {
	float all = near(p), pick = rnd() * all, sum = 0., part = 0.; int who = -1;
	for (int i = 0; i < uCount; i++) { vec4 e = texelFetch(uDice, ivec2(i, 0), 0); vec3 to = e.xyz - p; float k = e.w * e.w / dot(to, to); sum += k; if (who < 0 && sum >= pick) { who = i; part = k; } }
	if (who < 0 || part <= 0.) return vec3(0.);
	vec4 e = texelFetch(uDice, ivec2(who, 0), 0); vec3 to = normalize(e.xyz - p), t, b; basis(to, t, b); vec2 r = rnd2();
	float wide = 1. - sqrt(1. - min(part, .98)), c = 1. - r.x * wide, s = sqrt(max(0., 1. - c * c)), w = 2. * PI * r.y; vec3 d = to * c + t * (cos(w) * s) + b * (sin(w) * s), bn; float face = dot(d, n);
	if (face <= 0.) return vec3(0.);
	float best = beams(p, d, 1e5, bn), seen = 0.;
	for (int i = 0; i < uCount; i++) {
		vec4 a = texelFetch(uDice, ivec2(i, 0), 0); vec3 oc = p - a.xyz; float k = dot(oc, d);
		if (k * k - dot(oc, oc) + a.w * a.w <= 0.) continue;
		Die x = die(i, a.xyz); vec4 q = vec4(-x.q.xyz, x.q.w); vec3 lo = spin(q, oc), ld = spin(q, d); float tn, tf; int f, g;
		if (!through(x.kind, x.faces, lo, ld, tn, tf, f, g) || tn < 1e-3 || tn > best) continue;
		best = tn; seen = 0.;
		if (i == who) {
			vec4 c0 = texelFetch(uPlanes, ivec2(f * 3, x.kind), 0), c1 = texelFetch(uPlanes, ivec2(f * 3 + 1, x.kind), 0), c2 = texelFetch(uPlanes, ivec2(f * 3 + 2, x.kind), 0); vec3 lp = lo + ld * tn, rel = lp - c1.xyz;
			vec2 uv = vec2(dot(rel, cross(c2.xyz, c0.xyz)), dot(rel, c2.xyz)) / c1.w; float crack; mixture(lp, x.id, crack);
			seen = (textureLod(uInk, (vec2(mod(c2.w, 10.), floor(c2.w / 10.)) + clamp(uv * vec2(.5, -.5) + .5, .01, .99)) / vec2(10., 7.), max(0., log2(uTexel / c1.w)) + 1.).r + crack * .8) * mix(1., .22, x.dim);
		}
	}
	return uGlow * seen * face * 2. * wide * all / part;
}

/** A direction in two numbers. */
vec2 fold (vec3 n) { n /= abs(n.x) + abs(n.y) + abs(n.z); return n.y >= 0. ? n.xz : (1. - abs(n.zx)) * vec2(n.x >= 0. ? 1. : -1., n.z >= 0. ? 1. : -1.); }

/** 'paint': the colour of the surface itself, by which all its light is coloured. 'guide': which way it faces, how far away it is, and what it is. */
vec3 path (vec3 o, vec3 d, out vec3 paint, out vec4 guide) {
	vec3 light = vec3(0.), left = vec3(1.), soak = -log(max(uA, vec3(.02))) / uIn.y;
	bool mirror = true, lamp = true, milky = false, spread = false, dull = false, known = false, warmed = false; float ground = 0.;
	/* The clear die the ray is in right now, or -1 */
	int within = -1;
	guide = vec4(0.); paint = vec3(1.);
	for (int bounce = 0; bounce < 12; bounce++) {
		if (bounce >= uDeep) { if (within >= 0) light += left * vec3(.11, .1, .085) * uLamp.w; break; }
		// The lantern is asked once per bounce, at the end: for this place, seen from this side, with this weight
		vec3 askAt = vec3(0.), askN = vec3(0.), ask = vec3(0.), shine = vec3(0.), v = -d; float even = 0.;
		// What does the ray meet first?
		float best = 1e5; int what = 0, who = 0, side = 0; vec3 n = vec3(0., 1., 0.), lp = vec3(0.), ld = vec3(0.);
		Die hit = Die(vec3(0.), vec4(0., 0., 0., 1.), 0, 0, 0., 0.);
		if (within < 0) {
			if (d.y < 0.) {
				float t = -o.y / d.y; vec2 p = o.xz + d.xz * t;
				if (t > 1e-3) { if (abs(p.x) < uTray.x && abs(p.y) < uTray.y) { best = t; what = 1; } else { best = (-.6 - o.y) / d.y; what = 2; } }
			}
			vec3 bn; float bt = beams(o, d, best, bn);
			if (bt < best) { best = bt; what = 3; n = bn; }
		}
		int many = within >= 0 || close(o, d, best) ? uCount : 0;
		for (int i = 0; i < many; i++) {
			vec4 a = texelFetch(uDice, ivec2(i, 0), 0);
			vec3 at = a.xyz, oc = o - at;
			float b = dot(oc, d), h = b * b - dot(oc, oc) + a.w * a.w;
			if (within < 0 ? h > 0. && -b - sqrt(max(h, 0.)) < best && -b + sqrt(max(h, 0.)) > 0. : i == within) {
				Die x = die(i, at);
				vec4 q = vec4(-x.q.xyz, x.q.w);
				vec3 lo = spin(q, oc), l = spin(q, d);
				float tn, tf; int fn, ff;
				bool yes = through(x.kind, x.faces, lo, l, tn, tf, fn, ff);
				if (within >= 0) { yes = true; tn = max(tf, 2e-4); fn = ff; }
				if (yes && tn > 1e-4 && tn < best) { best = tn; what = 4; who = i; side = fn; hit = x; lp = lo + l * tn; ld = l; }
			}
		}
		if (known) { known = false; if (what == 0) break; if (d.y > ground) light -= left * sky(o, d, true, lamp); }
		if (what == 0) { vec3 c = left * sky(o, d, mirror, lamp); if (dull) c = min(c, vec3(.25)); light += c; break; }
		float s = 1e6;
		if (within >= 0) { s = -log(max(1e-6, 1. - rnd())) / (uIn.z * 2.6 + 1e-4); if (s < best) lp -= ld * (best - s); }
		vec3 p = o + d * min(s, best);

		if (what < 4) {
			vec3 col; float coat = 0., rough = .4;
			if (what == 1) {
				// Velvet: short fibres that catch the light when seen from the side
				vec4 f = vec4(.5), g = vec4(.5);
				if (bounce == 0) { f = .5 * (cloth(vec3(p.x * 17. + p.z * 5.3, p.z * 17. - p.x * 5.3, p.x * .7)) + cloth(vec3(p.x * 9.1 - p.z * 11.7, p.z * 9.1 + p.x * 11.7, p.z * .6 + 3.))); g = cloud(vec3(p.xz * .31, 4.)); }
				col = uFelt * (.55 + .55 * f.x + .5 * g.x);
				float edge = min(uTray.x - abs(p.x), uTray.y - abs(p.z));
				col *= .55 + .45 * smoothstep(0., .5, edge);
				n = normalize(vec3((f.y - .5) * .9, 1., (f.z - .5) * .9));
				col += uFelt * 1.6 * pow(1. - max(0., -d.y), 3.);
			} else {
				vec2 uv = what == 2 ? p.xz * .022 : abs(n.x) > .5 || (abs(p.x) > uTray.x && abs(p.z) < uTray.y + abs(p.x) - uTray.x) ? vec2(p.z * .045, (p.x + p.y) * .06 + .3) : vec2(p.x * .045, (p.z + p.y) * .06 + .1);
				col = textureLod(uWood, uv, 1.).rgb; col = col * col * (what == 2 ? .3 : 1.15);
				if (what == 3) { col *= vec3(1., .74, .5); coat = .045; rough = .34; }
			}
			if (bounce == 0) {
				// The grain of the velvet is in the way its fibres stand, so that belongs to its colour here
				vec3 to = normalize(uLamp.xyz - p);
				paint = what == 1 ? max(col, vec3(.004)) * max(.1, dot(n, to)) / to.y : col + .05;
				rimN = n; rimCol = col;
				guide = vec4(fold(what == 1 ? vec3(0., 1., 0.) : n), best, float(what) * 8.);
			}
#ifdef SEE
			break;
#endif
			float fr = fresnel(max(0., -dot(d, n)), coat), ask1 = max(fr, .4);
			if (coat > 0. && bounce > 0) { shine = left * fr; even = rough; askAt = p; askN = n; }
			// What the polish mirrors of the room is looked up in twelve directions at once. A ray only has to find out where something stands in the way
			if (bounce == 0 && coat > 0.) { rimFr = fr; known = true; ground = -2.; vec3 c = vec3(0.); for (int k = 0; k < 12; k++) { vec3 r = reflect(d, facet(-d, n, rough)); if (dot(r, n) > 0.) c += room(r, true); } light += fr * c / 12.; }
			if (coat > 0. && rnd() < ask1) { left *= fr / ask1; d = reflect(d, facet(-d, n, rough)); if (dot(d, n) <= 0.) break; o = p + n * .002; mirror = true; lamp = false; dull = true; }
			else { known = false; left *= col; if (coat > 0.) left *= (1. - fr) / (1. - ask1); if (bounce > 0 || what == 2) ask = left / PI; askAt = p; askN = n; o = p + n * .002; d = around(n); mirror = false; lamp = false; dull = true; warmed = bounce == 0; }
		} else {
			float crack; vec3 stuff = mixture(lp, hit.id, crack);
			vec4 c0 = texelFetch(uPlanes, ivec2(side * 3, hit.kind), 0), c1 = texelFetch(uPlanes, ivec2(side * 3 + 1, hit.kind), 0), c2 = texelFetch(uPlanes, ivec2(side * 3 + 2, hit.kind), 0);
			vec3 fn = c0.xyz, up = c2.xyz, right = cross(up, fn), rel = lp - c1.xyz;
			vec2 uv = vec2(dot(rel, right), dot(rel, up)) / c1.w, grid = vec2(10., 7.), base = vec2(mod(c2.w, 10.), floor(c2.w / 10.)), st = (base + clamp(uv * vec2(.5, -.5) + .5, .01, .99)) / grid;
			float lod = max(0., log2(uTexel / c1.w)) + (bounce > 0 ? 1. : 0.), e = 1.1 * exp2(lod) / 2560.;
			// The patch of the engraving that one point of the screen covers. On a face seen from the side it is long and narrow
			vec2 gx = vec2(exp2(lod) / 2560., 0.), gy = vec2(0., exp2(lod) / 1792.);
			if (bounce == 0) {
				vec3 wn = spin(hit.q, fn), px = uRight * 2. * best / float(uSize.x), py = uUp * 2. * best / float(uSize.y); float k = 1. / min(dot(d, wn), -.05); vec4 q = vec4(-hit.q.xyz, hit.q.w);
				px = spin(q, px - d * dot(px, wn) * k); py = spin(q, py - d * dot(py, wn) * k);
				gx = vec2(dot(px, right), -dot(px, up)) * .5 / c1.w / grid; gy = vec2(dot(py, right), -dot(py, up)) * .5 / c1.w / grid;
			}
			float ink = textureGrad(uInk, st, gx, gy).r;
			// Real dice are tumbled: their edges are round
			vec3 ln = fn; float worn = 0.;
			for (int f = 0; f < 20; f++) { if (f >= hit.faces) break; if (f != side) { vec4 pl = texelFetch(uPlanes, ivec2(f * 3, hit.kind), 0); float k = clamp(1. - (pl.w - dot(pl.xyz, lp)) / .075, 0., 1.); ln += pl.xyz * k * k; worn = max(worn, k); } }
			ln = normalize(ln);
			vec3 flatN = spin(hit.q, fn);
			if (within >= 0) {
				if (s < best) {
					// Something milky in the way: it scatters the light. From here on the lantern is only asked, and counts for more: if a ray could also hit it by luck, that would be a spark
					left *= exp(-soak * s * .35) * min(vec3(1.), stuff * 1.12 + .02);
					if (!milky) { ask = left / PI * (1.55 + .1 / max(uIn.z, .1)); askAt = p; milky = true; } else light += left * vec3(.1, .07, .045) * uLamp.w * .3;
					spread = true; vec2 r = rnd2(); float z = 1. - 2. * r.x, m = sqrt(max(0., 1. - z * z)), w = 6.2831853 * r.y;
					d = normalize(vec3(m * cos(w), m * sin(w), z) + .3 * d); o = p;
				} else {
					left *= exp(-soak * best);
					vec3 en = spin(hit.q, ln), r = refract(d, -en, 1.5);
					o = p - flatN * 1e-3;
					if (rnd() < ink * .4) { left *= uInkCol * .8; light += left * .16 * uLamp.w; d = around(-flatN); }
					// The rounded edges bend light most: that is what makes clear dice sparkle
					else if (dot(r, r) < .5 || dot(r, flatN) <= 0. || rnd() < fresnel(dot(d, en), .04)) d = reflect(d, -flatN);
					else { o = p + flatN * .003; d = r; within = -1; milky = false; mirror = true; lamp = !dull && !spread; }
				}
			} else {
				vec2 g = vec2(textureGrad(uInk, st + vec2(e, 0.), gx, gy).g - textureGrad(uInk, st - vec2(e, 0.), gx, gy).g, textureGrad(uInk, st - vec2(0., e), gx, gy).g - textureGrad(uInk, st + vec2(0., e), gx, gy).g);
				n = spin(hit.q, normalize(ln + (right * g.x + up * g.y) * .55));
				if (dot(n, -d) < .02) n = normalize(n - d * (.05 - dot(n, d)));
				float dim = mix(1., .22, hit.dim);
				if (bounce == 0) guide = vec4(fold(n), best, 64. + float(who) * 20. + float(side) + (ink > .5 ? .5 : 0.));
				if (bounce == 0) own = uGlow.x > 0. ? (ink + crack * .8) * dim : 0.; else if (warmed) warmed = false; else light += left * uGlow * (ink + crack * .8) * dim;
				left *= dim;
				bool inky = rnd() < ink;
				float metal = inky ? uIn.w : uMat.x, rough = inky ? uInkRough : uMat.y;
				vec3 col = inky ? uInkCol : stuff;
				if (uMat.x > .5 && !inky) { col = mix(col, uA * 1.08, smoothstep(.2, .9, worn) * .7); rough = mix(rough * (.7 + .9 * cloud(lp * 3. + hit.id).x), .16, worn * .6); }
				if (int(uMat.z) == 5 && !inky) col = mix(col, uA * 1.1, worn * .5);
				if (bounce == 0) {
					vec3 skin = stuff;
					if (uMat.x > .5) skin = mix(skin, uA * 1.08, smoothstep(.2, .9, worn) * .7);
					if (int(uMat.z) == 5) skin = mix(skin, uA * 1.1, worn * .5);
					paint = max(mix(mix(skin, vec3(1.), uIn.x), uInkCol, ink), vec3(.03)) * dim;
#ifdef SEE
					// Flakes just under the surface, each lying its own way, drawn as soft round points: how near does the way of the light come to each?
					// Those that don't catch the lantern stay faint, and none lies in a row with others, or they would look like grain
					if (uMat.w > 0. && uGlow.x <= 0.) {
						vec3 rd = refract(d, n, 1. / 1.5), in1 = spin(vec4(-hit.q.xyz, hit.q.w), rd), to = normalize(uLamp.xyz - p), last = vec3(1e5);
						for (int k = 0; k < 14; k++) {
							vec3 cell = floor((lp + in1 * .43 * (float(k) + .5) / 14.) * 15.), c = (cell + .5 + (vec3(hash(cell + 2.3), hash(cell + 7.7), hash(cell + 4.9)) - .5) * .4) / 15. - lp;
							float deep = dot(c, in1), soft = smoothstep(.34, .02, length(c - in1 * deep) * 15.) * smoothstep(.0, .05, deep) * smoothstep(.43, .3, deep);
							if (cell != last && soft > 0. && hash(cell + hit.id * 7.) < uMat.w * .3) {
								vec3 gn = normalize(vec3(hash(cell + 1.7), hash(cell + 5.1), hash(cell + 9.3)) - .5);
								own += soft * (.08 + 16. * pow(max(0., dot(reflect(d, spin(hit.q, normalize((dot(gn, fn) < 0. ? -gn : gn) + fn * .9))), to)), 26.));
							}
							last = cell;
						}
						own *= .2 * .14 * uLamp.w * (1. - fresnel(max(0., -dot(d, n)), .045)) * uIn.x * (1. - ink) * dim;
					}
#endif
				}
#ifdef SEE
				break;
#endif
				vec2 pickH = rnd2(); vec3 h = facet(-d, n, rough, pickH);
				float cosi = max(0., -dot(d, h));
				bool shiny = metal > .5;
				float fr = fresnel(cosi, .045), ask1 = max(fr, bounce == 0 ? .1 : .3), pick = rnd();
				if (bounce == 0) {
					// What a die mirrors of the room is looked up in six directions at once, as on the rim, or the glints on fine engravings would come and go. Below the horizon there is always something in the way
					vec3 c = vec3(0.);
					for (int k = 0; k < 6; k++) {
						vec3 hk = facet(-d, n, rough, vec2(fract(pickH.x + float(k) * .618034), (float(k) + pickH.y) / 6.)), r = reflect(d, hk); float away = pow(1. - max(0., -dot(d, hk)), 5.);
						if (dot(r, flatN) <= .001) r = reflect(r, flatN);
						if (r.y > 0.) c += (shiny ? col + (1. - col) * away : vec3(.045 + .955 * away)) * sky(p, r, true, rough <= .14);
					}
					light += left * c / 6.; known = shiny || pick < ask1; ground = 0.;
				}
				if (!shiny && pick >= ask1) left *= (1. - fr) / (1. - ask1);
				if (shiny || pick < ask1) {
					vec3 r = reflect(d, h);
					if (dot(r, flatN) <= .001) r = reflect(r, flatN);
					if (shiny) left *= col + (1. - col) * pow(1. - cosi, 5.); else left *= fr / ask1;
					o = p + flatN * .002; d = r; mirror = true; lamp = true;
					// The duller the mirror, the better it is to ask for the lantern than to hope for it
					if (rough > .14) { shine = left; even = rough; askAt = o; askN = n; lamp = false; }
				} else if (!inky && uIn.x > 0. && rnd() < uIn.x) {
					vec3 rd = refract(d, h, 1. / 1.5);
					if (dot(rd, flatN) > -.02) rd = normalize(rd - flatN * (dot(rd, flatN) + .05));
					// A flake just under the surface, each lying its own way
					float deep = .03 + .4 * rnd();
					vec3 gp = lp + spin(vec4(-hit.q.xyz, hit.q.w), rd) * deep, cell = floor(gp * 15.);
					if (hash(cell + hit.id * 7.) < uMat.w * .3 && length(fract(gp * 15.) - .5) < .42) {
						vec3 gn = normalize(vec3(hash(cell + 1.7), hash(cell + 5.1), hash(cell + 9.3)) - .5);
						vec3 gw = spin(hit.q, normalize((dot(gn, fn) < 0. ? -gn : gn) + fn * .9)), to = normalize(uLamp.xyz - p);
						if (bounce > 0) light += left * vec3(1., .93, .8) * uLamp.w * (.25 + 16. * pow(max(0., dot(reflect(d, gw), to)), 26.)) * .2;
						left *= .35;
					}
					o = p - flatN * .001; d = rd; within = who; milky = false;
				} else {
					left *= col;
					o = p + flatN * .002;
					ask = left / PI; askAt = o; askN = n;
					d = around(n); if (dot(d, flatN) < 0.) d = reflect(d, flatN);
					mirror = false; lamp = false; dull = true;
				}
			}
		}
		if (dot(ask, ask) + even > 0.) { vec3 to, c = lit(askAt, askN, to); light += ask * c; if (even > 0.) {
			float g = gleam(askN, v, to, even);
			// The first mirror looks at eight parts of the lantern: one alone would make its gleam flicker
			if (bounce == 0) { float turn = 2. * PI * rnd(), off = rnd(); g = 0.; for (int k = 0; k < 8; k++) { float r = sqrt((float(k) + off) / 8.) * lampSize(), w = float(k) * 2.39996 + turn; g += gleam(askN, v, normalize(uLamp.xyz + vec3(cos(w) * r, 0., sin(w) * r) - askAt), even) / 8.; } }
			light += min(shine * c * g, vec3(dull ? .25 : 9.));
		} }
		if (bounce > 1 && within < 0) { float k = clamp(max(left.r, max(left.g, left.b)), .05, .95); if (rnd() > k) break; left /= k; }
	}
	return light;
}

/** Always through the middle of the point: a ray beside an edge would see something else than its neighbours. SHOW makes the edges soft. */
vec3 way () { vec2 uv = gl_FragCoord.xy / vec2(uSize) * 2. - 1.; return normalize(uFront + uRight * uv.x + uUp * uv.y); }
`;

/** What is seen: the colour of each surface, which way it faces, how far it is (less than 0: a shadow of a die may fall there) and what it is.
 *  The depth sorts points by how many rays they get, because the card passes over whole blocks that lie too far back:
 *  .2 for dice, which mirror things; .4 for the tray; .9 for bits of it that rest, in turn, while dice move. */
export const SEE = `${HEAD}
#define SEE
${SCENE}${PATH}
layout(location = 0) out vec4 oPaint;
layout(location = 1) out vec4 oGuide;
uniform int uSkip; // 1 to 4: whose turn it is to rest. 0: nobody's
void main () {
	seed = 1u; vec3 d = way(), paint; vec4 guide;
	path(uEye, d, paint, guide);
	if ((guide.w == 8. || guide.w == 24.) && (shadowed(uEye + d * guide.z) || uGlow.x > 0. && near(uEye + d * guide.z) > .08)) guide.z = -guide.z;
	oPaint = vec4(paint, own); oGuide = guide;
	ivec2 bit = ivec2(gl_FragCoord.xy) / 2; bool rest = false;
	// Every second bit in turn where a shadow may fall, and on the rim. Elsewhere the light stays as it is, so every fourth is enough
	if (uSkip > 0) rest = guide.z < 0. || guide.w == 24. ? ((bit.x + bit.y + uSkip) & 1) == 0 : ((bit.x & 1) + (bit.y & 1) * 2) != (uSkip & 1) * 3 + (uSkip > 2 ? 1 - 2 * (uSkip & 1) : 0);
	gl_FragDepth = guide.w >= 64. ? .2 : rest ? .9 : .4;
}`;

/** One more ray for each point. */
export const TRACE = `${HEAD}${SCENE}${PATH}
out vec4 o;
void main () {
	ivec2 px = ivec2(gl_FragCoord.xy);
	uvec3 v = uvec3(uint(px.x), uint(px.y), uint(uFrame)) * 1664525u + 1013904223u;
	v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
	seed = v.x ^ v.z; nth = 0;
	vec4 guide; vec3 paint, d = way(), c = path(uEye, d, paint, guide);
	// The lantern's light on cloth and rim isn't left to chance, nor is the glow of dice
	if (guide.w == 8. || guide.w == 24.) {
		vec3 p = uEye + d * guide.z, to = normalize(uLamp.xyz - p); nth = 11;
		if (uGlow.x > 0.) { vec3 g = vec3(0.); for (int k = 0; k < 4; k++) g += embers(p + rimN * .003, rimN); c += rimCol * (guide.w == 24. ? 1. - rimFr : 1.) * g / 4.; }
		nth = 14;
		if (guide.w == 8.) c += paint * shade(p) * to.y / PI;
		else if (dot(rimN, to) > 0.) {
			float g = 0., turn = 2. * PI * rnd(), off = rnd();
			for (int k = 0; k < 12; k++) { float r = sqrt((float(k) + off) / 12.) * lampSize(), w = float(k) * 2.39996 + turn; g += min(gleam(rimN, -d, normalize(uLamp.xyz + vec3(cos(w) * r, 0., sin(w) * r) - p), .34), 60.); }
			c += shade(p + rimN * .004) * dot(rimN, to) * (rimCol * (1. - rimFr) / PI + rimFr * g / 12.);
		}
	}
	// One lucky ray must not leave a white dot
	float m = max(c.r, max(c.g, c.b)); if (!(m < 1e9)) c = vec3(0.); else if (m > uMost) c *= uMost / m;
	o = vec4(c, 1.);
}`;

const TOOLS = `
float lum (vec3 c) { return dot(c, vec3(.3, .59, .11)); }
// Very bright and very dark light on one scale from 0 to 4, or a spark would outweigh all its neighbours
vec3 squash (vec3 c) { return c / (1. + max(0., lum(c)) * .25); }
vec3 swell (vec3 c) { return c / max(1. - max(0., lum(c)) * .25, .004); }
`;

/** The new light without the colour of what it falls on, and beside it what that is. Points that rested are marked with -9. */
export const PART = `${HEAD}${TOOLS}
out vec4 o;
uniform sampler2D uLight, uPaint, uGuide;
void main () { ivec2 p = ivec2(gl_FragCoord.xy); vec4 l = texelFetch(uLight, p, 0), c = texelFetch(uPaint, p, 0); o = vec4(l.a > 0. ? squash(l.rgb / l.a / max(c.rgb, vec3(1e-4))) : vec3(-9.), texelFetch(uGuide, p, 0).w); }`;

/** Joins the new light with what the last picture already knew about the same places, wherever they were in it.
 *  Out come the light of each point with how many rays stand behind it, and the same light with how far it may still be off. */
export const MERGE = `${HEAD}${TOOLS}
layout(location = 0) out vec4 oKeep;
layout(location = 1) out vec4 oNext;
uniform sampler2D uPart, uLight, uGuide, uOld, uOldGuide, uDice;
uniform vec3 uEye, uRight, uUp, uFront, uEye0, uRight0, uUp0, uFront0;
uniform vec2 uKeep; // how many old rays may count, on the tray and on dice
uniform float uFade; // after this many new rays the old ones are forgotten. 0: they never are
uniform int uPast;
uniform vec2 uTray, uTray0; // how big the tray is, and was
vec3 spin (vec4 q, vec3 v) { return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
const float SPARK = 3., ROOM = 1.5;
void main () {
	ivec2 p = ivec2(gl_FragCoord.xy), size = textureSize(uPart, 0), top = size - 1;
	vec4 now = texelFetch(uPart, p, 0); float id = now.a, side = floor(id), rays = texelFetch(uLight, p, 0).a;
	vec3 m = vec3(0.), mm = vec3(0.); float n = 0., most = 0., next = 0., least = 9., last = 9.;
	for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
		vec4 s = texelFetch(uPart, clamp(p + ivec2(x, y), ivec2(0), top), 0);
		if (s.a != id || s.r <= -9.) continue;
		m += s.rgb; mm += s.rgb * s.rgb; n += 1.;
		if (x != 0 || y != 0) { float l = lum(s.rgb); if (l > most) { next = most; most = l; } else next = max(next, l); if (l < least) { last = least; least = l; } else last = min(last, l); }
	}
	m /= max(n, 1.); mm /= max(n, 1.);
	vec3 var = max(vec3(0.), mm - m * m);
	// A spark or a hole that at most one neighbour knows of is chance, as long as there are few rays
	float l = lum(now.rgb);
	if (n > 2. && rays > 0. && rays < 16. && l > next * SPARK) now.rgb *= next * SPARK / l;
	if (n > 2. && rays > 0. && rays < 16. && last > .004 && l < last / SPARK) now.rgb = m * last / SPARK / max(lum(m), .001);
	// On cloth and rim that goes for each colour by itself: what a red die leaves there is hardly brighter, but red
	if (n > 8. && id < 64. && rays > 0. && rays < 16.) { vec3 room = 2. * sqrt(var); now.rgb = clamp(now.rgb, m - room, m + room); }
	// What rested has its neighbours to go by
	if (rays == 0.) { now.rgb = m; rays = .25; }
	vec3 c = swell(now.rgb), old = vec3(0.); float k = 0.;
	if (uPast == 1) {
		vec4 g = texelFetch(uGuide, p, 0);
		vec2 uv = (vec2(p) + .5) / vec2(size) * 2. - 1.;
		vec3 at = uEye + normalize(uFront + uRight * uv.x + uUp * uv.y) * abs(g.z);
		bool moved = id >= 64. || g.z < 0. || uTray != uTray0;
		// The rim moves along when the tray grows
		if (id == 24.) at.xz -= sign(at.xz) * vec2(greaterThan(abs(at.xz), uTray)) * (uTray - uTray0);
		float want = id;
		if (id >= 64.) {
			// Where was this spot of the die in the last picture?
			int who = int((id - 64.) / 20.);
			vec4 a = texelFetch(uDice, ivec2(who, 0), 0), b = texelFetch(uDice, ivec2(who, 1), 0), q = texelFetch(uDice, ivec2(who, 2), 0), r = texelFetch(uDice, ivec2(who, 3), 0);
			at = spin(r, spin(vec4(-q.xyz, q.w), at - a.xyz)) + b.xyz;
			want = b.w < 0. ? -1. : id + (b.w - float(who)) * 20.;
		}
		vec3 v = at - uEye0; float z = dot(v, uFront0);
		if (z > 0. && want >= 0.) {
			vec2 was = vec2(dot(v, uRight0) / dot(uRight0, uRight0), dot(v, uUp0) / dot(uUp0, uUp0)) / z * .5 + .5;
			ivec2 end = textureSize(uOld, 0) - 1;
			vec2 f = was * vec2(end + 1) - .5; ivec2 i0 = ivec2(floor(f)); f = fract(f);
			float sum = 0., had = 0.;
			for (int j = 0; j < 4; j++) {
				ivec2 e = ivec2(j & 1, j >> 1), q = i0 + e;
				if (q.x < 0 || q.y < 0 || q.x > end.x || q.y > end.y) continue;
				vec4 g0 = texelFetch(uOldGuide, q, 0);
				if (g0.w != want) continue;
				if (g0.z < 0.) moved = true;
				float w = (e.x == 1 ? f.x : 1. - f.x) * (e.y == 1 ? f.y : 1. - f.y); vec4 h = texelFetch(uOld, q, 0);
				old += squash(h.rgb) * w; had += h.a * w; sum += w;
			}
			if (sum > .02) {
				old /= sum; had /= sum;
				k = min(had, id >= 64. ? uKeep.y : uKeep.x) * (uFade > 0. ? max(0., 1. - rays / uFade) : 1.);
				// Shadows and mirrors move on: what the neighbours no longer show is forgotten. Where no shadow is or was, nothing changes
				vec3 room = sqrt(var) * (id >= 64. ? ROOM : moved ? 1. : 4.) + (moved ? .004 : .05), was = old;
				old = clamp(old, m - room, m + room);
				if (moved) k /= 1. + 3. * lum(abs(was - old)) / lum(room);
				old = swell(old);
			}
		}
	}
	oKeep = vec4((old * k + c * rays) / (k + rays), k + rays);
	float off = n > 3. ? sqrt(lum(var)) : .35;
	oNext = vec4(squash(oKeep.rgb), off * sqrt(rays / (k + rays)));
}`;

/** Takes the grain out of the light: blends neighbours that belong to the same surface, as far as they differ by no more than chance.
 *  The weights .8, .4 and .15 are the ones that let nothing of a pattern through that changes from point to point: 1 - 4 * .8 + 4 * .4 + 4 * .15 = 0, and 1 - 4 * .4 + 4 * .15 = 0. */
export const SMOOTH = `${HEAD}${TOOLS}
out vec4 o;
uniform sampler2D uLight, uGuide;
uniform int uStep;
void main () {
	ivec2 p = ivec2(gl_FragCoord.xy), top = textureSize(uLight, 0) - 1;
	vec4 g0 = texelFetch(uGuide, p, 0), c0 = texelFetch(uLight, p, 0);
	bool die = g0.w >= 64.; float who = die ? floor((g0.w - 64.) / 20.) : g0.w, l0 = lum(c0.rgb), sharp = 1. / (12. * c0.a * c0.a + 2e-5 * min(1., l0 * 4.) + 1e-7), turn = die ? 45. : 9.;
	if (uStep > 1 && c0.a < .0005 + .003 * l0) { o = c0; return; }
	vec3 sum = c0.rgb; float w = 1., off = c0.a * c0.a, lo = 1e9, hi = -1e9, near = 0.;
	for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
		if (x == 0 && y == 0 || abs(x) + abs(y) > 2) continue;
		ivec2 q = clamp(p + ivec2(x, y) * uStep, ivec2(0), top);
		vec4 g = texelFetch(uGuide, q, 0);
		if (die ? floor((g.w - 64.) / 20.) != who || fract(g.w) != fract(g0.w) : g.w != who) continue;
		vec4 c = texelFetch(uLight, q, 0);
		vec2 e = g.xy - g0.xy; float lc = lum(c.rgb), d = lc - l0, k = (abs(x) + abs(y) == 1 ? .8 : x == 0 || y == 0 ? .15 : .4) * exp(-d * d * sharp - dot(e, e) * turn);
		sum += c.rgb * k; w += k; off += c.a * c.a * k * k;
		if (abs(x) < 2 && abs(y) < 2) { lo = min(lo, lc); hi = max(hi, lc); near += 1.; }
	}
	o = vec4(sum / w, sqrt(off) / w);
	// No point stands out alone from all around it: that would be a spark or a hole
	float l = lum(o.rgb), good = clamp(l, lo, hi); if (uStep == 1 && near > 2.5 && l != good) o.rgb = l > 1e-3 ? o.rgb * good / l : vec3(good);
}`;

/** Gives the light back the colour of what it falls on, and adds what shines by itself. */
export const JOIN = `${HEAD}${TOOLS}
out vec4 o;
uniform sampler2D uLight, uPaint; uniform vec3 uGlow;
void main () { ivec2 p = ivec2(gl_FragCoord.xy); vec4 c = texelFetch(uPaint, p, 0); o = vec4(max(vec3(0.), swell(texelFetch(uLight, p, 0).rgb) * c.rgb) + c.a * (uGlow.x > 0. ? uGlow : vec3(1., .93, .8)), 1.); }`;

/** Bright things shine a little beyond their edge. First only what is very bright, on a small picture, then blurred along and across. */
export const SOFT = `${HEAD}
out vec4 o;
uniform sampler2D uLight; uniform vec2 uSize, uWay; uniform float uBright;
void main () {
	vec2 uv = gl_FragCoord.xy / uSize; vec3 c = vec3(0.);
	if (uBright > 0.) { for (int y = 0; y < 2; y++) for (int x = 0; x < 2; x++) { vec4 t = texture(uLight, uv + (vec2(float(x), float(y)) - .5) * .5 / uSize); c += min(vec3(6.), max(vec3(0.), t.rgb / max(t.a, 1e-4) * uBright - 1.2)) * .25 * .09; } }
	else for (int i = -7; i <= 7; i++) { float k = float(i); c += texture(uLight, uv + uWay * k / uSize).rgb * exp(-k * k * .045) * .1197; }
	o = vec4(c, 1.);
}`;

const SCREEN = `
out vec4 o;
uniform sampler2D uLight, uSoft, uGuide; uniform vec2 uSize; uniform float uBright;
float thing (float w) { return w < 64. ? w : floor((w - 64.) / 20.) + 1000.; }
vec3 tone (vec3 c) { return clamp(c * (2.51 * c + .03) / (c * (2.43 * c + .59) + .14), 0., 1.); }
vec4 screen (vec3 c) { return vec4(pow(c, vec3(1. / 2.2)) + (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 255., 1.); }
`;

/** From light to screen colours. Points where two things meet are marked with a depth of .2 for EDGE. */
export const SHOW = `${HEAD}${SCREEN}
void main () {
	vec2 uv = gl_FragCoord.xy / uSize; ivec2 size = textureSize(uGuide, 0), p = ivec2(uv * vec2(size)); float own = thing(texelFetch(uGuide, clamp(p, ivec2(0), size - 1), 0).w); bool edge = false;
	for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) if (thing(texelFetch(uGuide, clamp(p + ivec2(x, y), ivec2(0), size - 1), 0).w) != own) edge = true;
	o = screen(tone(texture(uLight, uv).rgb * uBright + texture(uSoft, uv).rgb));
	gl_FragDepth = edge ? .2 : .9;
}`;

/** Soft edges. Sixteen looks tell how much of a point belongs to which thing, and each takes its colour from the nearest point of the same thing. */
export const EDGE = `${HEAD}${SCENE}${SCREEN}
uniform vec3 uEye, uRight, uUp, uFront;
/** What a ray meets first, by the numbers of 'thing'. */
float met (vec3 o, vec3 d) {
	float best = 1e5, what = 0.; vec3 n;
	if (d.y < 0.) { float t = -o.y / d.y; vec2 p = abs(o.xz + d.xz * t); if (p.x < uTray.x && p.y < uTray.y) { best = t; what = 8.; } else { best = (-.6 - o.y) / d.y; what = 16.; } }
	float b = beams(o, d, best, n); if (b < best) { best = b; what = 24.; }
	if (close(o, d, best)) for (int i = 0; i < uCount; i++) {
		vec4 a = texelFetch(uDice, ivec2(i, 0), 0); vec3 oc = o - a.xyz; float k = dot(oc, d);
		if (k * k - dot(oc, oc) + a.w * a.w > 0.) {
			Die x = die(i, a.xyz); vec4 q = vec4(-x.q.xyz, x.q.w); float tn, tf; int fn, ff;
			if (through(x.kind, x.faces, spin(q, oc), spin(q, d), tn, tf, fn, ff) && tn < best) { best = tn; what = 1000. + float(i); }
		}
	}
	return what;
}
void main () {
	ivec2 size = textureSize(uGuide, 0), p = ivec2(gl_FragCoord.xy / uSize * vec2(size)); vec3 soft = texture(uSoft, gl_FragCoord.xy / uSize).rgb, c = vec3(0.);
	for (int i = 0; i < 16; i++) {
		vec2 at = (gl_FragCoord.xy + vec2((float(i) + .5) / 16., fract(float(i) * .618034 + .3)) - .5) / uSize, s = at * 2. - 1., f = at * vec2(size) - .5;
		float what = met(uEye, normalize(uFront + uRight * s.x + uUp * s.y)), w = 0.; vec3 sum = vec3(0.);
		for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
			ivec2 q = clamp(p + ivec2(x, y), ivec2(0), size - 1); vec2 e = vec2(q) - f; float k = exp(-dot(e, e) * 3.) * (thing(texelFetch(uGuide, q, 0).w) == what ? 1. : 1e-5);
			sum += texelFetch(uLight, q, 0).rgb * k; w += k;
		}
		c += tone(sum / w * uBright + soft) / 16.;
	}
	o = screen(c);
}`;
