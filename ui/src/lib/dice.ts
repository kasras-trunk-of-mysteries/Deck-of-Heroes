/** A fair roll: values that would favour low faces are thrown again. */
export function rollDie (faces: number): number {
	const top = Math.floor(2 ** 32 / faces) * faces;
	const x = new Uint32Array(1);
	do crypto.getRandomValues(x); while (x[0] >= top);
	return 1 + x[0] % faces;
}
