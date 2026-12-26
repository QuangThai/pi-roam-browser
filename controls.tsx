import { IconButton, type IconButtonProps, Tooltip } from "@earendil-works/elanor-react";
import { createContext, useContext } from "react";

/** Where menus and tooltips are drawn: inside the pane while it fills the screen, since nothing outside it shows then. */
export const PopupContainer = createContext<HTMLElement | null>(null);

export function usePopupContainer() {
	return useContext(PopupContainer) ?? undefined;
}

type IconActionProps = { label: string; keys?: string | null } & Omit<IconButtonProps, "aria-label">;

/** An icon button whose name, and keys if it has any, show on hover and keyboard focus. */
export function IconAction({ label, keys, ...props }: IconActionProps) {
	const container = usePopupContainer();
	return (
		<Tooltip.Root>
			<Tooltip.Trigger render={<IconButton {...props} aria-label={label} />} />
			<Tooltip.Portal container={container}>
				<Tooltip.Positioner>
					<Tooltip.Popup>{keys ? `${label} (${keys})` : label}</Tooltip.Popup>
				</Tooltip.Positioner>
			</Tooltip.Portal>
		</Tooltip.Root>
	);
}
