import { browserPlugin } from "./plugin.ts";

export const messages = browserPlugin.messages({
	en: {
		title: "Browser",
		tools: "Browser tools",
		note: "Control Chromium in a private conversation. Tabs share project sign-ins. Taking over pauses agent access for the entire project.",
		hidden: "Agents cannot control the browser.",
		denied: "Browser requires an owner-only session with a local working folder.",
		error: (reason: string) => reason,
		tool: (label: string) => label,
		palette: "Browser command palette",
		switcher: "Switch browser tabs",
		address: "Go to the browser's address",
		reload: "Reload the page",
		hardReload: "Hard reload the page",
		back: "Back in the browser",
		forward: "Forward in the browser",
		newTab: "New browser tab",
		reopenTab: "Reopen the last closed browser tab",
		closeTab: "Close the browser tab",
	},
});
