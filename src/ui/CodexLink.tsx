// "Open in Codex" + "Copy" for one place (link format: ../shared/codexLink.ts). A browser cannot tell whether an app
// took the link, so nothing here says that it opened.
import { AppWindow, Check, Copy } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { CODEX_NEEDS, codexLink, type CodexPlace } from "../shared/codexLink.ts";
import { cn } from "./tokens.ts";

const BASE = "inline-flex items-center justify-center gap-1.5 rounded-md border text-xs font-semibold transition-colors pointer-coarse:min-h-11";
const FULL = "min-h-7 border-line bg-elevated/70 px-2 text-fg hover:border-accent/60 hover:bg-elevated";
const ICON = "h-7 w-7 border-transparent text-muted hover:bg-elevated/60 hover:text-fg pointer-coarse:w-11";

/** `compact`: icons only, for list rows */
export function CodexLink({ compact, className, ...place }: CodexPlace & { compact?: boolean; className?: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const url = codexLink(place);
  if (!url) return null;
  const copy = () => {
    const ask = () => window.prompt("Copy this link", url);
    if (!navigator.clipboard) { ask(); return; }
    navigator.clipboard.writeText(url).then(() => {
      setCopied(true);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(false), 1600);
    }, ask);
  };
  const of = place.name ? `: ${place.name}` : "", CopyIcon = copied ? Check : Copy, look = cn(BASE, compact ? ICON : FULL);
  return (
    <span className={cn("inline-flex shrink-0 items-center", compact ? "gap-0.5" : "gap-1.5", className)}>
      <a href={url} className={look} title={`Open in Codex. ${CODEX_NEEDS}`} aria-label={`Open in Codex${of}`}><AppWindow aria-hidden className="h-3.5 w-3.5" />{!compact && "Open in Codex"}</a>
      <button type="button" onClick={copy} className={look} title="Copy the Codex link, to paste on its Navigation page" aria-label={`Copy Codex link${of}`}><CopyIcon aria-hidden className="h-3.5 w-3.5" />{!compact && (copied ? "Copied" : "Copy")}</button>
      <span role="status" className="sr-only">{copied ? "Link copied" : ""}</span>
    </span>
  );
}
