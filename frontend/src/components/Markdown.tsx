"use client";

import { memo } from "react";
import ReactMarkdown from "react-markdown";

const MENTION = /(^|[^\w.@-])@([\w.-]{3,50})/g;

type MdNode = { type: string; value?: string; children?: MdNode[]; data?: unknown };

function remarkMentions() {
  const split = (value: string): MdNode[] => {
    const out: MdNode[] = [];
    let last = 0;
    for (const m of value.matchAll(MENTION)) {
      const start = (m.index ?? 0) + m[1].length;
      if (start > last) out.push({ type: "text", value: value.slice(last, start) });
      out.push({ type: "emphasis", data: { hName: "span", hProperties: { className: "mention" } },
        children: [{ type: "text", value: "@" + m[2] }] });
      last = start + 1 + m[2].length;
    }
    if (last < value.length) out.push({ type: "text", value: value.slice(last) });
    return out;
  };
  const walk = (node: MdNode) => {
    if (!node.children || node.type === "link") return;
    node.children = node.children.flatMap((c) => (c.type === "text" ? split(c.value ?? "") : (walk(c), [c])));
  };
  return (tree: MdNode) => walk(tree);
}

export default memo(function Markdown({ text }: { text: string }) {
  return (
    <div className="md">
      <ReactMarkdown remarkPlugins={[remarkMentions]} disallowedElements={["img"]} unwrapDisallowed
        components={{ a: ({ node: _node, ...props }) => <a {...props} target="_blank" rel="noopener noreferrer nofollow" /> }}>
        {text}
      </ReactMarkdown>
    </div>
  );
});
