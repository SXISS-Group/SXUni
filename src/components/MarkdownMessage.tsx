import React from "react";
import { ExternalLink } from "./ExternalLink";

interface Props {
  content: string;
}

function renderInline(text: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const tokenRegex = /(`[^`]+`|\[[^\]\n]+\]\(https:\/\/[^\s)]+\)|https:\/\/[^\s<>]+|\*\*[^*]+\*\*|\*[^*\n]+\*|__[^_]+__)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith("`") && token.endsWith("`")) {
      nodes.push(
        <code
          key={`c-${keyIdx++}`}
          className="px-1.5 py-0.5 rounded-md bg-black/35 border border-white/10 font-mono text-[11px] text-accent"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith("https://")) {
      const url = token.replace(/[.,!?;:，。]+$/, "");
      nodes.push(<ExternalLink key={`link-${keyIdx++}`} url={url} />, token.slice(url.length));
    } else if (token.startsWith("[")) {
      const split = token.indexOf("](");
      nodes.push(<ExternalLink key={`link-${keyIdx++}`} url={token.slice(split + 2, -1)}>{token.slice(1, split)}</ExternalLink>);
    } else if (
      (token.startsWith("**") && token.endsWith("**")) ||
      (token.startsWith("__") && token.endsWith("__"))
    ) {
      nodes.push(
        <strong key={`b-${keyIdx++}`} className="font-extrabold text-textPrimary">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith("*") && token.endsWith("*")) {
      nodes.push(
        <em key={`i-${keyIdx++}`} className="italic opacity-90">
          {token.slice(1, -1)}
        </em>
      );
    }
    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

export const MarkdownMessage: React.FC<Props> = ({ content }) => {
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  const blocks: React.ReactNode[] = [];
  let i = 0;
  let bKey = 0;

  while (i < lines.length) {
    const raw = lines[i];
    const trimmed = raw.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Блок кода ```
    if (trimmed.startsWith("```")) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      blocks.push(
        <pre
          key={`pre-${bKey++}`}
          className="p-2.5 rounded-xl bg-black/40 border border-white/10 overflow-x-auto font-mono text-[11px] leading-relaxed text-purple-100"
        >
          <code>{codeLines.join("\n")}</code>
        </pre>
      );
      continue;
    }

    // Разделитель --- или ***
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push(
        <hr key={`hr-${bKey++}`} className="border-t border-white/15 my-2" />
      );
      i++;
      continue;
    }

    // Заголовки ### / ## / #
    const headMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (headMatch) {
      const level = headMatch[1].length;
      const cls =
        level === 1
          ? "text-sm font-black text-accent mt-1"
          : "text-xs font-extrabold text-accent mt-1";
      blocks.push(
        <div key={`h-${bKey++}`} className={cls}>
          {renderInline(headMatch[2])}
        </div>
      );
      i++;
      continue;
    }

    // Цитаты > ...
    if (trimmed.startsWith(">")) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ""));
        i++;
      }
      blocks.push(
        <blockquote
          key={`q-${bKey++}`}
          className="pl-3 pr-2.5 py-1.5 rounded-r-xl border-l-2 border-accent bg-accent/10 text-textPrimary/95 space-y-1"
        >
          {quoteLines.map((ql, idx) => (
            <div key={idx}>{renderInline(ql)}</div>
          ))}
        </blockquote>
      );
      continue;
    }

    // Маркированный список (-, *, •)
    if (/^[-*•]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ""));
        i++;
      }
      blocks.push(
        <ul key={`ul-${bKey++}`} className="space-y-1 pl-1">
          {items.map((it, idx) => (
            <li key={idx} className="flex items-start gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-accent mt-1.5 shrink-0" />
              <span className="flex-1">{renderInline(it)}</span>
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Нумерованный список (1. 2.)
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: { num: string; text: string }[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        const m = lines[i].trim().match(/^(\d+)\.\s+(.+)$/);
        if (m) items.push({ num: m[1], text: m[2] });
        i++;
      }
      blocks.push(
        <ol key={`ol-${bKey++}`} className="space-y-1 pl-1">
          {items.map((it, idx) => (
            <li key={idx} className="flex items-start gap-1.5">
              <span className="text-accent font-extrabold font-mono text-[11px] shrink-0">
                {it.num}.
              </span>
              <span className="flex-1">{renderInline(it.text)}</span>
            </li>
          ))}
        </ol>
      );
      continue;
    }

    // Обычный абзац
    const paraLines: string[] = [trimmed];
    i++;
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !/^(#{1,3}\s+|```|>|[-*•]\s+|\d+\.\s+|-{3,}$|\*{3,}$)/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i].trim());
      i++;
    }
    blocks.push(
      <p key={`p-${bKey++}`} className="leading-relaxed">
        {paraLines.map((pl, idx) => (
          <React.Fragment key={idx}>
            {idx > 0 && <br />}
            {renderInline(pl)}
          </React.Fragment>
        ))}
      </p>
    );
  }

  return <div className="space-y-2 text-xs leading-relaxed break-words">{blocks}</div>;
};
