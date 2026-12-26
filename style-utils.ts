export async function copyText(text: string) {
	if (!navigator.clipboard?.writeText) throw new Error("Clipboard access requires a secure connection.");
	await navigator.clipboard.writeText(text);
}

export function color(value: string) {
	const rgb = /^rgb\((\d+), (\d+), (\d+)\)$/.exec(value);
	if (!rgb) return value === "rgba(0, 0, 0, 0)" ? "transparent" : value;
	return (
		"#" +
		rgb
			.slice(1)
			.map((c) => Number(c).toString(16).padStart(2, "0"))
			.join("")
			.toUpperCase()
	);
}
