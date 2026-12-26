// Where the table stands. What each place looks like is written in places.css, under the same names.
/** `night`: the darkest colour of the place, --night in places.css. The window needs it before there is a page. `bar`: its title bar and the writing on it. */
export interface Place { id: string; name: string; say: string; night: string; bar: [string, string] }
export const PLACES: Place[] = [
	{id: "tavern", name: "Candlelit Tavern", say: "Old oak, parchment and brass", night: "#0d0805", bar: ["#180e06", "#f0d692"]},
	{id: "moons", name: "Three Moons", say: "Night blue, silver and moonlight", night: "#060914", bar: ["#0b1022", "#e6edfa"]},
	{id: "glade", name: "Elven Glade", say: "Moss, gold and light through leaves", night: "#080d05", bar: ["#0f1809", "#f3e6a0"]},
	{id: "lair", name: "Dragon's Lair", say: "Black rock, copper and embers", night: "#0a0403", bar: ["#160806", "#ffcf8e"]},
	{id: "sea", name: "Captain's Cabin", say: "Worn planks under a swinging lantern", night: "#040d0f", bar: ["#08181b", "#f0dfa0"]},
	{id: "castle", name: "Haunted Castle", say: "Dark paper, for playing late at night", night: "#070305", bar: ["#12080b", "#eaded2"]},
	{id: "frost", name: "Frozen North", say: "Ice, steel and paper white as snow", night: "#aebfd0", bar: ["#c3d1de", "#12304e"]},
	{id: "temple", name: "Sunlit Temple", say: "Marble, gold and morning sun", night: "#d9cfba", bar: ["#e6dcc8", "#6b3411"]},
];
export const placeOf = (id?: string | null): Place => PLACES.find(p => p.id === id) ?? PLACES[0];
/** Any place but this one. */
export const elsewhere = (id: string): string => { const l = PLACES.filter(p => p.id !== id); return l[Math.floor(Math.random() * l.length)].id; };
/** What the window around the page needs to know. */
export const windowOf = (p: Place): {night: string; bar: string; text: string} => ({night: p.night, bar: p.bar[0], text: p.bar[1]});
/** What the table is made of, for the rim of the dice tray. */
export const tableOf = (id: string): string => `tex/table${id === "tavern" ? "" : `-${id}`}.webp`;

// The settings arrive a moment after the first picture. Until then this knows where the table stands, or every start would flash up as the tavern
const KEY = "deck-of-heroes:place";
export const hinted = (): string => { try { return placeOf(localStorage.getItem(KEY)).id; } catch { return PLACES[0].id; } };
export const hint = (id: string): void => { try { localStorage.setItem(KEY, id); } catch { /* then it does flash up */ } };
