import { type Command, useKeyMatch } from "@earendil-works/pi-roam/v1/web";
import { messages } from "./messages.ts";
import { browserPlugin } from "./plugin.ts";

type Name =
	| "palette"
	| "switcher"
	| "address"
	| "reload"
	| "hardReload"
	| "back"
	| "forward"
	| "newTab"
	| "closeTab"
	| "reopenTab";

function shortcut(id: string, title: Name, keys: Command["keys"]): Command {
	return { id: browserPlugin.id(id), title: messages.message(title), keys };
}

/**
 * The browser's commands. They belong to the pane, so a key reaches them only from inside it: Ctrl+R in the chat still
 * reloads Pi. A person changes the keys in Pi's settings. Ctrl+T and Ctrl+W aren't here, as browsers keep both.
 */
export const shortcuts = {
	palette: shortcut("palette", "palette", ["mod+k"]),
	switcher: shortcut("switcher", "switcher", ["alt+q"]),
	address: shortcut("focus-address", "address", ["mod+l"]),
	reload: shortcut("reload", "reload", ["mod+r"]),
	hardReload: shortcut("hard-reload", "hardReload", ["mod+shift+r"]),
	back: shortcut("back", "back", [
		{ key: "alt+left", platform: "other" },
		{ key: "mod+[", platform: "mac" },
	]),
	forward: shortcut("forward", "forward", [
		{ key: "alt+right", platform: "other" },
		{ key: "mod+]", platform: "mac" },
	]),
	newTab: shortcut("new-tab", "newTab", ["alt+t"]),
	reopenTab: shortcut("reopen-tab", "reopenTab", ["alt+shift+t"]),
	closeTab: shortcut("close-tab", "closeTab", ["alt+w"]),
};

/** Whether a key pressed on the page is one of the pane's own, by the keys in effect now. */
export function useShortcutMatch() {
	const matches = [
		useKeyMatch(shortcuts.palette),
		useKeyMatch(shortcuts.switcher),
		useKeyMatch(shortcuts.address),
		useKeyMatch(shortcuts.reload),
		useKeyMatch(shortcuts.hardReload),
		useKeyMatch(shortcuts.back),
		useKeyMatch(shortcuts.forward),
		useKeyMatch(shortcuts.newTab),
		useKeyMatch(shortcuts.closeTab),
		useKeyMatch(shortcuts.reopenTab),
	];
	return (event: KeyboardEvent) => matches.some((match) => match(event));
}
