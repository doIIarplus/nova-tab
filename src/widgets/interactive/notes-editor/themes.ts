export interface NotesTheme {
  id: string;
  name: string;
  preview: { bg: string; fg: string; accent: string };

  // Typography
  fontFamily: string;
  fontSize: number;        // px
  lineHeight: number;      // unitless ratio
  headingFontFamily?: string;

  // Colors
  textColor: string;
  textMuted: string;
  headingColor: string;
  linkColor: string;
  accentColor: string;
  bgColor: string;
  bgSecondary: string;     // code blocks, inline code bg
  borderColor: string;
  placeholderColor: string;

  // Code
  codeFontFamily: string;
  codeTextColor: string;

  // Checkboxes
  checkboxColor: string;
  checkedTextColor: string;

  // Background image
  bgImage?: string;
  bgImageOpacity?: number; // 0-1
}

export const NOTES_THEMES: NotesTheme[] = [
  {
    id: "default",
    name: "Default",
    preview: { bg: "#1a1a2e", fg: "#c8c8d8", accent: "#7b7bf7" },
    fontFamily: "system-ui, -apple-system, sans-serif",
    fontSize: 14,
    lineHeight: 1.65,
    // Use app theme CSS variables so colors adapt to light/dark mode automatically
    textColor: "var(--color-surface-200)",
    textMuted: "var(--color-surface-500)",
    headingColor: "var(--color-surface-100)",
    linkColor: "var(--color-accent-400)",
    accentColor: "var(--color-accent-500)",
    bgColor: "transparent",
    bgSecondary: "var(--color-surface-850)",
    borderColor: "var(--color-surface-700)",
    placeholderColor: "var(--color-surface-500)",
    codeFontFamily: "ui-monospace, 'SF Mono', 'Cascadia Code', 'Fira Code', monospace",
    codeTextColor: "var(--color-accent-400)",
    checkboxColor: "var(--color-accent-500)",
    checkedTextColor: "var(--color-surface-500)",
  },
  {
    id: "notion",
    name: "Notion",
    preview: { bg: "#ffffff", fg: "#37352f", accent: "#2eaadc" },
    fontFamily: "'Georgia', 'Times New Roman', serif",
    fontSize: 15,
    lineHeight: 1.7,
    textColor: "#37352f",
    textMuted: "#9b9a97",
    headingColor: "#1a1a1a",
    linkColor: "#2eaadc",
    accentColor: "#2eaadc",
    bgColor: "#ffffff",
    bgSecondary: "#f7f6f3",
    borderColor: "#e3e2de",
    placeholderColor: "#b4b4b0",
    codeFontFamily: "'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace",
    codeTextColor: "#eb5757",
    checkboxColor: "#2eaadc",
    checkedTextColor: "#9b9a97",
  },
  {
    id: "github",
    name: "GitHub",
    preview: { bg: "#0d1117", fg: "#e6edf3", accent: "#58a6ff" },
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif",
    fontSize: 14,
    lineHeight: 1.6,
    textColor: "#e6edf3",
    textMuted: "#7d8590",
    headingColor: "#f0f6fc",
    linkColor: "#58a6ff",
    accentColor: "#58a6ff",
    bgColor: "#0d1117",
    bgSecondary: "#161b22",
    borderColor: "#30363d",
    placeholderColor: "#484f58",
    codeFontFamily: "'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace",
    codeTextColor: "#79c0ff",
    checkboxColor: "#58a6ff",
    checkedTextColor: "#484f58",
  },
  {
    id: "dracula",
    name: "Dracula",
    preview: { bg: "#282a36", fg: "#f8f8f2", accent: "#bd93f9" },
    fontFamily: "'Fira Sans', system-ui, sans-serif",
    fontSize: 14,
    lineHeight: 1.6,
    textColor: "#f8f8f2",
    textMuted: "#6272a4",
    headingColor: "#f8f8f2",
    linkColor: "#8be9fd",
    accentColor: "#bd93f9",
    bgColor: "#282a36",
    bgSecondary: "#44475a",
    borderColor: "#44475a",
    placeholderColor: "#6272a4",
    codeFontFamily: "'Fira Code', 'Cascadia Code', monospace",
    codeTextColor: "#50fa7b",
    checkboxColor: "#bd93f9",
    checkedTextColor: "#6272a4",
  },
  {
    id: "solarized",
    name: "Solarized",
    preview: { bg: "#002b36", fg: "#839496", accent: "#268bd2" },
    fontFamily: "'Noto Sans', 'Segoe UI', system-ui, sans-serif",
    fontSize: 14,
    lineHeight: 1.65,
    textColor: "#839496",
    textMuted: "#586e75",
    headingColor: "#93a1a1",
    linkColor: "#268bd2",
    accentColor: "#268bd2",
    bgColor: "#002b36",
    bgSecondary: "#073642",
    borderColor: "#073642",
    placeholderColor: "#586e75",
    codeFontFamily: "'Source Code Pro', monospace",
    codeTextColor: "#2aa198",
    checkboxColor: "#268bd2",
    checkedTextColor: "#586e75",
  },
  {
    id: "rose-pine",
    name: "Rose Pine",
    preview: { bg: "#191724", fg: "#e0def4", accent: "#c4a7e7" },
    fontFamily: "system-ui, -apple-system, sans-serif",
    fontSize: 14,
    lineHeight: 1.65,
    textColor: "#e0def4",
    textMuted: "#6e6a86",
    headingColor: "#e0def4",
    linkColor: "#9ccfd8",
    accentColor: "#c4a7e7",
    bgColor: "#191724",
    bgSecondary: "#26233a",
    borderColor: "#26233a",
    placeholderColor: "#6e6a86",
    codeFontFamily: "ui-monospace, 'SF Mono', monospace",
    codeTextColor: "#f6c177",
    checkboxColor: "#c4a7e7",
    checkedTextColor: "#6e6a86",
  },
  {
    id: "parchment",
    name: "Parchment",
    preview: { bg: "#f4ecd8", fg: "#433422", accent: "#8b6914" },
    fontFamily: "'Libre Baskerville', 'Georgia', serif",
    fontSize: 15,
    lineHeight: 1.75,
    headingFontFamily: "'Playfair Display', 'Georgia', serif",
    textColor: "#433422",
    textMuted: "#8a7a66",
    headingColor: "#2a1f10",
    linkColor: "#8b6914",
    accentColor: "#8b6914",
    bgColor: "#f4ecd8",
    bgSecondary: "#ece4ce",
    borderColor: "#d4c9ae",
    placeholderColor: "#b0a48e",
    codeFontFamily: "'Courier New', Courier, monospace",
    codeTextColor: "#7a4e1e",
    checkboxColor: "#8b6914",
    checkedTextColor: "#b0a48e",
  },
  {
    id: "nord",
    name: "Nord",
    preview: { bg: "#2e3440", fg: "#d8dee9", accent: "#88c0d0" },
    fontFamily: "'Inter', system-ui, sans-serif",
    fontSize: 14,
    lineHeight: 1.6,
    textColor: "#d8dee9",
    textMuted: "#4c566a",
    headingColor: "#eceff4",
    linkColor: "#88c0d0",
    accentColor: "#88c0d0",
    bgColor: "#2e3440",
    bgSecondary: "#3b4252",
    borderColor: "#3b4252",
    placeholderColor: "#4c566a",
    codeFontFamily: "'JetBrains Mono', 'Fira Code', monospace",
    codeTextColor: "#a3be8c",
    checkboxColor: "#88c0d0",
    checkedTextColor: "#4c566a",
  },
  {
    id: "monokai",
    name: "Monokai",
    preview: { bg: "#272822", fg: "#f8f8f2", accent: "#a6e22e" },
    fontFamily: "system-ui, -apple-system, sans-serif",
    fontSize: 14,
    lineHeight: 1.6,
    textColor: "#f8f8f2",
    textMuted: "#75715e",
    headingColor: "#f8f8f2",
    linkColor: "#66d9ef",
    accentColor: "#a6e22e",
    bgColor: "#272822",
    bgSecondary: "#3e3d32",
    borderColor: "#3e3d32",
    placeholderColor: "#75715e",
    codeFontFamily: "'Fira Code', monospace",
    codeTextColor: "#e6db74",
    checkboxColor: "#a6e22e",
    checkedTextColor: "#75715e",
  },
];

export function getThemeById(id: string): NotesTheme {
  return NOTES_THEMES.find((t) => t.id === id) ?? NOTES_THEMES[0]!;
}

/** Build CSS custom properties from a theme for inline style application */
export function themeToCSS(theme: NotesTheme): Record<string, string> {
  return {
    "--notes-font-family": theme.fontFamily,
    "--notes-font-size": `${theme.fontSize}px`,
    "--notes-line-height": String(theme.lineHeight),
    "--notes-heading-font-family": theme.headingFontFamily ?? theme.fontFamily,
    "--notes-text": theme.textColor,
    "--notes-text-muted": theme.textMuted,
    "--notes-heading": theme.headingColor,
    "--notes-link": theme.linkColor,
    "--notes-accent": theme.accentColor,
    "--notes-bg": theme.bgColor,
    "--notes-bg-secondary": theme.bgSecondary,
    "--notes-border": theme.borderColor,
    "--notes-placeholder": theme.placeholderColor,
    "--notes-code-font": theme.codeFontFamily,
    "--notes-code-text": theme.codeTextColor,
    "--notes-checkbox": theme.checkboxColor,
    "--notes-checked-text": theme.checkedTextColor,
  };
}

/** Merge a base theme with user overrides from displayOptions */
export function resolveTheme(options: Record<string, unknown>): NotesTheme {
  const base = getThemeById(String(options.themeId ?? "default"));
  const result = { ...base };

  if (options.fontFamily) result.fontFamily = String(options.fontFamily);
  if (options.fontSize) result.fontSize = Number(options.fontSize);
  if (options.lineHeight) result.lineHeight = Number(options.lineHeight);
  if (options.headingFontFamily) result.headingFontFamily = String(options.headingFontFamily);
  if (options.textColor) result.textColor = String(options.textColor);
  if (options.textMuted) result.textMuted = String(options.textMuted);
  if (options.headingColor) result.headingColor = String(options.headingColor);
  if (options.linkColor) result.linkColor = String(options.linkColor);
  if (options.accentColor) result.accentColor = String(options.accentColor);
  if (options.editorBgColor) result.bgColor = String(options.editorBgColor);
  if (options.bgSecondary) result.bgSecondary = String(options.bgSecondary);
  if (options.borderColor) result.borderColor = String(options.borderColor);
  if (options.codeFontFamily) result.codeFontFamily = String(options.codeFontFamily);
  if (options.codeTextColor) result.codeTextColor = String(options.codeTextColor);
  if (options.bgImage) result.bgImage = String(options.bgImage);
  if (options.bgImageOpacity != null) result.bgImageOpacity = Number(options.bgImageOpacity);

  return result;
}
