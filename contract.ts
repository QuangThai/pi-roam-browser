import { method, obj, Server, SessionId, str } from "@earendil-works/pi-roam/v1";
import { ConversationKey, toolSwitches } from "@earendil-works/pi-roam/v1/harness";
import { browserPlugin } from "./plugin.ts";
import { Command } from "./protocol.ts";

export const BROWSER_SWITCHES = [
	"new",
	"navigate",
	"select",
	"close",
	"back",
	"forward",
	"reload",
	"tabs",
	"read",
	"screenshot",
	"resize",
	"click",
	"fill",
	"type",
	"key",
	"mouse",
	"scroll",
	"evaluate",
	"diagnostics",
	"debug",
	"checks",
	"inspect",
	"upload",
	"download",
] as const;

export function migrateBrowserSwitches(old: unknown, from: number) {
	if ((from !== 1 && from !== 2) || !Array.isArray(old)) throw new Error("Unexpected browser switch data");
	const disabled = old.map((value): (typeof BROWSER_SWITCHES)[number] | "manage" => {
		if (value === "manage") return value;
		const name = BROWSER_SWITCHES.find((tool) => tool === value);
		if (!name) throw new Error("Unknown browser switch");
		return name;
	});
	if (from === 1 && disabled.includes("diagnostics") && !disabled.includes("debug")) disabled.push("debug");
	if (
		(disabled.includes("debug") || disabled.includes("diagnostics") || disabled.includes("tabs")) &&
		!disabled.includes("checks")
	)
		disabled.push("checks");
	return disabled;
}
export const BrowserToolsKind = browserPlugin.thing("tools", toolSwitches(BROWSER_SWITCHES, "Browser tools"));

export const Browser = browserPlugin.remote("browser", {
	version: 1,
	params: { session: SessionId },
	hostAddress: () => Server(),
	admission: obj({}),
	state: {},
	methods: { run: method(obj({ conversation: ConversationKey, command: Command }), str()) },
});
