import "@fontsource/almendra/latin-400.css";
import "@fontsource/almendra/latin-700.css";
import "@fontsource/alegreya/latin-400.css";
import "@fontsource/alegreya/latin-400-italic.css";
import "@fontsource/alegreya/latin-500.css";
import "@fontsource/alegreya/latin-700.css";
import "@fontsource/alegreya/latin-700-italic.css";
import "@fontsource/alegreya-sc/latin-500.css";
import "@fontsource/im-fell-english/latin-400.css";
import "@fontsource/im-fell-english/latin-400-italic.css";
import "@fontsource/im-fell-english-sc/latin-400.css";
import "./numbers.css";
import "./style.css";
import {mount} from "svelte";
import App from "./App.svelte";
import {game} from "./lib/game.svelte.ts";

mount(App, {target: document.getElementById("app")!});
void game.open();

// The window calls this just before it closes, so the last change is never lost
Object.assign(window, {lastWords: () => { void game.saveNow(); void game.savePlayNow(); }});
