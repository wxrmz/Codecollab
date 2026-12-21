import { loader } from "@monaco-editor/react";

loader.config({ paths: { vs: "/monaco/vs" } });

export * from "@monaco-editor/react";
export { default } from "@monaco-editor/react";
