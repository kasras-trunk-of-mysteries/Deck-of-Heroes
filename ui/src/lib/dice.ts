/** Rolls "2d6". */
export function rollDice (text: string): number {
	const [, n, faces] = /^(\d*)d(\d+)$/.exec(text)!;
	return Array.from({length: Number(n || 1)}, () => rollDie(Number(faces))).reduce((a, b) => a + b, 0);
}
/** A fair roll: values that would favour low faces are thrown again. */
export function rollDie (faces: number): number {
	const top = Math.floor(2 ** 32 / faces) * faces;
	const x = new Uint32Array(1);
	do crypto.getRandomValues(x); while (x[0] >= top);
	return 1 + x[0] % faces;
}
/** Rolls "1d8+1d12" or "2d6+3". */
export const rollSum = (text: string): number => [...text.replace(/\s+/g, "").matchAll(/([+-]?)(\d*d\d+|\d+)/g)].reduce((n, [, sign, x]) => n + (sign === "-" ? -1 : 1) * (x.includes("d") ? rollDice(x) : Number(x)), 0);
