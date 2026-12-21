import type * as MonacoNS from "monaco-editor";

export const THEME = "codecollab-ascii";

export function defineTheme(monaco: typeof MonacoNS) {
  monaco.editor.defineTheme(THEME, {
    base: "vs-dark",
    inherit: true,
    rules: [
      { token: "", foreground: "d4d4d4" },
      { token: "comment", foreground: "6e6e6e", fontStyle: "italic" },
      { token: "keyword", foreground: "ffffff", fontStyle: "bold" },
      { token: "string", foreground: "a8a8a8" },
      { token: "number", foreground: "c8c8c8" },
      { token: "type", foreground: "ffffff" },
      { token: "delimiter", foreground: "8a8a8a" },
    ],
    colors: {
      "editor.background": "#141414",
      "editor.foreground": "#d4d4d4",
      "editorLineNumber.foreground": "#4d4d4d",
      "editorLineNumber.activeForeground": "#ffffff",
      "editorCursor.foreground": "#ffffff",
      "editor.lineHighlightBackground": "#1a1a1a",
      "editor.lineHighlightBorder": "#00000000",
      "editor.selectionBackground": "#ffffff30",
      "editor.inactiveSelectionBackground": "#ffffff18",
      "editorIndentGuide.background1": "#2a2a2a",
      "editorIndentGuide.activeBackground1": "#3d3d3d",
      "editorWidget.background": "#1b1b1b",
      "editorWidget.border": "#3d3d3d",
      "editorSuggestWidget.selectedBackground": "#e4e4e4",
      "editorSuggestWidget.selectedForeground": "#141414",
      "editorGutter.background": "#141414",
      "editorBracketHighlight.foreground1": "#d4d4d4",
      "editorBracketHighlight.foreground2": "#a8a8a8",
      "editorBracketHighlight.foreground3": "#8a8a8a",
      "scrollbarSlider.background": "#3d3d3d80",
      "scrollbarSlider.hoverBackground": "#8a8a8aa0",
      "diffEditor.insertedTextBackground": "#4caf8822",
      "diffEditor.removedTextBackground": "#e0525222",
      "diffEditor.insertedLineBackground": "#4caf8812",
      "diffEditor.removedLineBackground": "#e0525212",
    },
  });
}
