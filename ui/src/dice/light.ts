// The programs for the graphics card. The first one follows rays of light backwards: from the eye to the dice, off them or through them, to the lantern.

const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler3D;
`;
export const FULL = `${HEAD}void main () { vec2 p = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.); gl_Position = vec4(p, 0., 1.); }`;

export const TRACE = `${HEAD}
layout(location = 0) out vec4 oLight;
layout(location = 1) out vec4 oGuide;
uniform sampler2D uPlanes, uDice, uInk, uWood;
uniform sampler3D uCloud;
uniform ivec2 uSize;
uniform int uCount, uFrame, uDeep;
uniform vec3 uEye, uRight, uUp, uFront;
uniform vec2 uTray;
uniform float uMost;
uniform float uTexel;
uniform vec4 uLamp;
uniform vec3 uA, uB, uInkCol, uGlow, uFelt;
uniform vec4 uMat;   // metal, roughness, pattern, glitter
uniform vec4 uIn;    // clear, depth, milk, how metallic the ink is
uniform float uInkRough;

const float PI = 3.14159265;
const float RIM = .75, TALL = 1.05;
uint seed;
float rnd () { seed = seed * 747796405u + 2891336453u; uint w = ((seed >> ((seed >> 28u) + 4u)) ^ seed) * 277803737u; w = (w >> 22u) ^ w; return float(w) / 4294967296.; }
vec2 rnd2 () { return vec2(rnd(), rnd()); }
float hash (vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
/** Three independent clouds and, in the last number, plain soft noise. */
vec4 cloud (vec3 p) { return textureLod(uCloud, p * .125, 0.); }
vec3 spin (vec4 q, vec3 v) { return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void basis (vec3 n, out vec3 t, out vec3 b) { float s = n.z >= 0. ? 1. : -1., a = -1. / (s + n.z), c = n.x * n.y * a; t = vec3(1. + s * n.x * n.x * a, s * c, -s * n.x); b = vec3(c, s + n.y * n.y * a, -n.y); }
vec3 around (vec3 n) { vec2 r = rnd2(); float p = 2. * PI * r.x, s = sqrt(r.y); vec3 t, b; basis(n, t, b); return normalize(t * (cos(p) * s) + b * (sin(p) * s) + n * sqrt(max(0., 1. - r.y))); }
/** A mirror that is slightly rough: the little facets that can be seen from this side. */
vec3 facet (vec3 v, vec3 n, float rough) {
	float a = max(rough * rough, .0015);
	vec3 t, b; basis(n, t, b);
	vec3 l = normalize(vec3(a * dot(v, t), a * dot(v, b), max(dot(v, n), .001)));
	vec2 r = rnd2();
	float p = 2. * PI * r.x, z = (1. - r.y) * (1. + l.z) - l.z, s = sqrt(clamp(1. - z * z, 0., 1.));
	vec3 h = vec3(s * cos(p), s * sin(p), z) + l;
	return normalize(t * (a * h.x) + b * (a * h.y) + n * max(h.z, 1e-4));
}
float fresnel (float c, float f0) { return f0 + (1. - f0) * pow(clamp(1. - c, 0., 1.), 5.); }

struct Die { vec3 at; vec4 q; int kind, faces; float dim, id; };
Die die (int i, float when) {
	vec4 a = texelFetch(uDice, ivec2(i, 0), 0), b = texelFetch(uDice, ivec2(i, 1), 0), c = texelFetch(uDice, ivec2(i, 2), 0), d = texelFetch(uDice, ivec2(i, 3), 0), e = texelFetch(uDice, ivec2(i, 4), 0);
	return Die(mix(a.xyz, b.xyz, when), normalize(mix(c, d, when)), int(e.x), int(e.y), e.z, e.w);
}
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
float when;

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
	for (int i = 0; i < uCount; i++) {
		vec4 a = texelFetch(uDice, ivec2(i, 0), 0);
		vec3 at = mix(a.xyz, texelFetch(uDice, ivec2(i, 1), 0).xyz, when), oc = o - at;
		float b = dot(oc, d), h = b * b - dot(oc, oc) + a.w * a.w;
		if (h < 0. || -b + sqrt(h) < 0.) continue;
		Die x = die(i, when);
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

vec3 path (vec3 o, vec3 d, out vec4 guide) {
	vec3 light = vec3(0.), left = vec3(1.), soak = -log(max(uA, vec3(.02))) / uIn.y;
	bool mirror = true, lamp = true, milky = false, dull = false;
	/* The clear die the ray is in right now, or -1 */
	int within = -1;
	guide = vec4(0., 1., 0., 0.);
	for (int bounce = 0; bounce < 12; bounce++) {
		if (bounce >= uDeep) { if (within >= 0) light += left * vec3(.05, .035, .022) * uLamp.w; break; }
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
		for (int i = 0; i < uCount; i++) {
			vec4 a = texelFetch(uDice, ivec2(i, 0), 0);
			vec3 at = mix(a.xyz, texelFetch(uDice, ivec2(i, 1), 0).xyz, when), oc = o - at;
			float b = dot(oc, d), h = b * b - dot(oc, oc) + a.w * a.w;
			if (within < 0 ? h > 0. && -b - sqrt(max(h, 0.)) < best && -b + sqrt(max(h, 0.)) > 0. : i == within) {
				Die x = die(i, when);
				vec4 q = vec4(-x.q.xyz, x.q.w);
				vec3 lo = spin(q, oc), l = spin(q, d);
				float tn, tf; int fn, ff;
				bool yes = through(x.kind, x.faces, lo, l, tn, tf, fn, ff);
				if (within >= 0) { yes = true; tn = max(tf, 2e-4); fn = ff; }
				if (yes && tn > 1e-4 && tn < best) { best = tn; what = 4; who = i; side = fn; hit = x; lp = lo + l * tn; ld = l; }
			}
		}
		if (what == 0) { vec3 c = left * sky(o, d, mirror, lamp); if (dull) c = min(c, vec3(.6)); light += c; break; }
		float s = 1e6;
		if (within >= 0) { s = -log(max(1e-6, 1. - rnd())) / (uIn.z * 2.6 + 1e-4); if (s < best) lp -= ld * (best - s); }
		vec3 p = o + d * min(s, best);

		if (what < 4) {
			vec3 col; float coat = 0., rough = .4;
			if (what == 1) {
				// Velvet: short fibres that catch the light when seen from the side
				vec4 f = .5 * (cloud(vec3(p.x * 17. + p.z * 5.3, p.z * 17. - p.x * 5.3, p.x * .7)) + cloud(vec3(p.x * 9.1 - p.z * 11.7, p.z * 9.1 + p.x * 11.7, p.z * .6 + 3.))), g = cloud(vec3(p.xz * .31, 4.));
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
			if (bounce == 0) guide = vec4(n, float(what) * 8.);
			float fr = fresnel(max(0., -dot(d, n)), coat), ask1 = max(fr, .4);
			if (coat > 0.) { shine = left * fr; even = rough; askAt = p; askN = n; }
			if (coat > 0. && rnd() < ask1) { left *= fr / ask1; d = reflect(d, facet(-d, n, rough)); if (dot(d, n) <= 0.) break; o = p + n * .002; mirror = true; lamp = false; }
			else { left *= col; if (coat > 0.) left *= (1. - fr) / (1. - ask1); ask = left / PI; askAt = p; askN = n; o = p + n * .002; d = around(n); mirror = false; lamp = false; dull = true; }
		} else {
			float crack; vec3 stuff = mixture(lp, hit.id, crack);
			vec4 c0 = texelFetch(uPlanes, ivec2(side * 3, hit.kind), 0), c1 = texelFetch(uPlanes, ivec2(side * 3 + 1, hit.kind), 0), c2 = texelFetch(uPlanes, ivec2(side * 3 + 2, hit.kind), 0);
			vec3 fn = c0.xyz, up = c2.xyz, right = cross(up, fn), rel = lp - c1.xyz;
			vec2 uv = vec2(dot(rel, right), dot(rel, up)) / c1.w, grid = vec2(10., 7.), base = vec2(mod(c2.w, 10.), floor(c2.w / 10.)), st = (base + clamp(uv * vec2(.5, -.5) + .5, .01, .99)) / grid;
			float lod = max(0., log2(uTexel / c1.w)) + (bounce > 0 ? 1. : 0.), e = 1.1 * exp2(lod) / 2560.;
			float ink = textureLod(uInk, st, lod).r;
			// Real dice are tumbled: their edges are round
			vec3 ln = fn; float worn = 0.;
			for (int f = 0; f < 20; f++) { if (f >= hit.faces) break; if (f != side) { vec4 pl = texelFetch(uPlanes, ivec2(f * 3, hit.kind), 0); float k = clamp(1. - (pl.w - dot(pl.xyz, lp)) / .075, 0., 1.); ln += pl.xyz * k * k; worn = max(worn, k); } }
			ln = normalize(ln);
			vec3 flatN = spin(hit.q, fn);
			if (within >= 0) {
				if (s < best) {
					// Something milky in the way: it scatters the light
					left *= exp(-soak * s * .35) * min(vec3(1.), stuff * 1.12 + .02);
					if (!milky) { ask = left / PI * 1.5; askAt = p; milky = true; } else light += left * vec3(.1, .07, .045) * uLamp.w * .3;
					vec2 r = rnd2(); float z = 1. - 2. * r.x, m = sqrt(max(0., 1. - z * z)), w = 6.2831853 * r.y;
					d = normalize(vec3(m * cos(w), m * sin(w), z) + .3 * d); o = p;
				} else {
					left *= exp(-soak * best);
					vec3 en = spin(hit.q, ln), r = refract(d, -en, 1.5);
					o = p - flatN * 1e-3;
					if (rnd() < ink * .4) { left *= uInkCol * .8; light += left * .16 * uLamp.w; d = around(-flatN); }
					// The rounded edges bend light most: that is what makes clear dice sparkle
					else if (dot(r, r) < .5 || dot(r, flatN) <= 0. || rnd() < fresnel(dot(d, en), .04)) d = reflect(d, -flatN);
					else { o = p + flatN * .003; d = r; within = -1; milky = false; mirror = true; lamp = !dull; }
				}
			} else {
				vec2 g = vec2(textureLod(uInk, st + vec2(e, 0.), lod).g - textureLod(uInk, st - vec2(e, 0.), lod).g, textureLod(uInk, st - vec2(0., e), lod).g - textureLod(uInk, st + vec2(0., e), lod).g);
				n = spin(hit.q, normalize(ln + (right * g.x + up * g.y) * .55));
				if (dot(n, -d) < .02) n = normalize(n - d * (.05 - dot(n, d)));
				float dim = mix(1., .22, hit.dim);
				if (bounce == 0) guide = vec4(n, 64. + float(who) * 16. + ink * 4. + float(side) * .1);
				light += left * uGlow * (ink + crack * .8) * dim;
				left *= dim;
				bool inky = rnd() < ink;
				float metal = inky ? uIn.w : uMat.x, rough = inky ? uInkRough : uMat.y;
				vec3 col = inky ? uInkCol : stuff;
				if (uMat.x > .5 && !inky) { col = mix(col, uA * 1.08, smoothstep(.2, .9, worn) * .7); rough = mix(rough * (.7 + .9 * cloud(lp * 3. + hit.id).x), .16, worn * .6); }
				if (int(uMat.z) == 5 && !inky) col = mix(col, uA * 1.1, worn * .5);
				vec3 h = facet(-d, n, rough);
				float cosi = max(0., -dot(d, h));
				bool shiny = metal > .5;
				float fr = fresnel(cosi, .045), ask1 = max(fr, .3), pick = rnd();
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
						light += left * vec3(1., .93, .8) * uLamp.w * (.25 + 16. * pow(max(0., dot(reflect(d, gw), to)), 26.)) * .2;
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
		if (dot(ask, ask) + even > 0.) { vec3 to, c = lit(askAt, askN, to); light += ask * c; if (even > 0.) light += min(shine * c * gleam(askN, v, to, even), vec3(dull ? .6 : 9.)); }
		if (bounce > 1 && within < 0) { float k = clamp(max(left.r, max(left.g, left.b)), .05, .95); if (rnd() > k) break; left /= k; }
	}
	return light;
}

void main () {
	ivec2 px = ivec2(gl_FragCoord.xy);
	uvec3 v = uvec3(uint(px.x), uint(px.y), uint(uFrame)) * 1664525u + 1013904223u;
	v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
	seed = v.x ^ v.z;
	when = rnd();
	vec2 j = rnd2() + rnd2() - 1.; // a soft edge of one point
	vec2 uv = (vec2(px) + .5 + j * .6) / vec2(uSize) * 2. - 1.;
	vec4 guide;
	vec3 c = path(uEye, normalize(uFront + uRight * uv.x + uUp * uv.y), guide);
	// One lucky ray must not leave a white dot
	float m = max(c.r, max(c.g, c.b)); if (!(m >= 0.)) c = vec3(0.); else if (m > uMost) c *= uMost / m;
	oLight = vec4(c, 1.);
	oGuide = guide;
}`;

/** Takes the grain out: blends neighbours that belong to the same surface. Less and less the longer the picture stands still. */
export const SMOOTH = `${HEAD}
out vec4 o;
uniform sampler2D uLight, uGuide;
uniform int uStep; uniform float uSharp;
vec3 get (ivec2 p) { vec4 c = texelFetch(uLight, p, 0); return c.rgb / max(c.a, 1e-4); }
void main () {
	ivec2 p = ivec2(gl_FragCoord.xy), top = textureSize(uLight, 0) - 1;
	vec4 g0 = texelFetch(uGuide, p, 0); vec3 c0 = get(p); float l0 = sqrt(dot(c0, vec3(.3, .59, .11)));
	vec3 sum = c0; float w = 1.;
	for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
		if (x == 0 && y == 0) continue;
		ivec2 q = clamp(p + ivec2(x, y) * uStep, ivec2(0), top);
		vec4 g = texelFetch(uGuide, q, 0); vec3 c = get(q);
		float l = sqrt(dot(c, vec3(.3, .59, .11))), d = l - l0;
		float k = exp(-float(x * x + y * y) * .32) * exp(-abs(g.w - g0.w) * 1.7) * pow(max(0., dot(g.xyz, g0.xyz)), g0.w > 60. ? 40. : 4.) * exp(-d * d * uSharp);
		sum += c * k; w += k;
	}
	o = vec4(sum / w, 1.);
}`;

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

/** From light to screen colours. */
export const SHOW = `${HEAD}
out vec4 o;
uniform sampler2D uLight, uSoft; uniform vec2 uSize; uniform float uBright;
void main () {
	vec2 uv = gl_FragCoord.xy / uSize; vec4 t = texture(uLight, uv);
	vec3 c = t.rgb / max(t.a, 1e-4) * uBright;
	c += texture(uSoft, uv).rgb;
	c = c * (2.51 * c + .03) / (c * (2.43 * c + .59) + .14);
	c = pow(clamp(c, 0., 1.), vec3(1. / 2.2));
	c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 255.;
	o = vec4(c, 1.);
}`;
