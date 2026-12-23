// The interface's text components also run here, outside a browser. They only look whether a window exists.
(globalThis as any).window ??= {};
