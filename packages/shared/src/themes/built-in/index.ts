import type { Theme } from "../types";
import { catppuccinLatteTheme } from "./catppuccin-latte";
import { darkTheme } from "./ember";
import { lightTheme } from "./light";
import { monokaiTheme } from "./monokai";
import { solarizedLightTheme } from "./solarized-light";
import { solumflowDarkTheme } from "./solumflow-dark";
import { solumflowLightTheme } from "./solumflow-light";
import { vellumTheme } from "./vellum";
/**
 * All built-in themes
 */
export const builtInThemes: Theme[] = [
	darkTheme,
	lightTheme,
	monokaiTheme,
	catppuccinLatteTheme,
	solarizedLightTheme,
	vellumTheme,
	solumflowLightTheme,
	solumflowDarkTheme,
];

/**
 * Default theme ID
 */
export const DEFAULT_THEME_ID = "dark";

/**
 * Get a built-in theme by ID
 */
export function getBuiltInTheme(id: string): Theme | undefined {
	return builtInThemes.find((theme) => theme.id === id);
}

// Re-export individual themes
export {
	catppuccinLatteTheme,
	darkTheme,
	lightTheme,
	monokaiTheme,
	solarizedLightTheme,
	solumflowDarkTheme,
	solumflowLightTheme,
	vellumTheme,
};
