import { HexColor, userColorPattern } from "../common/user-color";

/** The named course colors, the app draws each with its own tag tones. */
export const UNI_COLORS = ["BLUE", "PLUM", "AMBER", "TEAL", "RED", "STONE", "GREEN"] as const;

/** A named color or one picked on the color wheel. */
export type UniColor = (typeof UNI_COLORS)[number] | HexColor;

export const UNI_COLOR_PATTERN = userColorPattern(UNI_COLORS);
