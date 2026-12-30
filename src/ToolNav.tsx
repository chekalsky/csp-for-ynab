import { tools } from "./tools";
import type { Tool } from "./oauth";

export function ToolNav({ tool, demo, change }: {
  tool: Tool; demo?: boolean; change?: (tool: Tool) => void;
}) {
  return <nav className="tool-nav" aria-label={demo ? "Demos" : "Tools"}>
    {(Object.keys(tools) as Tool[]).map(id =>
      <a key={id} href={`/${demo ? "demo" : "app"}/${id}`}
        aria-current={tool === id ? "page" : undefined}
        onClick={event => {
          if ((!change && tool !== id) || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          if (tool !== id) change?.(id);
        }}>
        {tools[id].name}
      </a>)}
  </nav>;
}
