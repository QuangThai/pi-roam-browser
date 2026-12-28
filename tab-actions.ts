import type { BrowserState } from "./protocol.ts";
import type { Act } from "./use-browser.ts";

export function tabActions(state: Pick<BrowserState, "tabs" | "active">, act: Act, index: number) {
	const tab = state.tabs[index];
	const url = tab.failed ?? tab.url;
	function closeGroup(right: boolean) {
		const targets = state.tabs.filter((other, i) => !other.pinned && other.id !== tab.id && (!right || i > index));
		if (targets.some((t) => t.id === state.active)) act({ action: "switch", tab: tab.id });
		for (const t of targets) act({ action: "close", tab: t.id });
	}
	return {
		duplicate: () => act({ action: "new", url: /^https?:/i.test(url) ? url : undefined }),
		closeGroup,
	};
}
