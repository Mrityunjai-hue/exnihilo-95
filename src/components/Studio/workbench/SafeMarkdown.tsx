/**
 * SafeMarkdown.tsx — Zero-Dependency, XSS-Free Pure React Markdown Renderer
 *
 * Parses headings (#..###), fenced code blocks, blockquotes, lists, bold, italic,
 * and inline code purely into React elements — zero dangerouslySetInnerHTML.
 */

'use client';

import React from 'react';

function renderInline(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const tokenRe = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*)/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = tokenRe.exec(text)) !== null) {
    if (match.index > last) {
      parts.push(text.slice(last, match.index));
    }
    const tok = match[0];
    if (tok.startsWith('`') && tok.endsWith('`')) {
      parts.push(
        <code key={key++} className="ex-nb-inline-code">
          {tok.slice(1, -1)}
        </code>
      );
    } else if (tok.startsWith('**') && tok.endsWith('**')) {
      const inner = tok.slice(2, -2);
      parts.push(
        <strong key={key++}>
          {inner.startsWith('`') && inner.endsWith('`') && inner.length > 2 ? (
            <code className="ex-nb-inline-code">{inner.slice(1, -1)}</code>
          ) : (
            inner
          )}
        </strong>
      );
    } else if (tok.startsWith('*') && tok.endsWith('*')) {
      parts.push(<em key={key++}>{tok.slice(1, -1)}</em>);
    }
    last = tokenRe.lastIndex;
  }

  if (last < text.length) {
    parts.push(text.slice(last));
  }
  return parts;
}

export const SafeMarkdown: React.FC<{ source: string }> = ({ source }) => {
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;
  let key = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Fenced code block
    if (line.trimStart().startsWith('```')) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trimStart().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      blocks.push(
        <pre key={key++} className="ex-nb-md-pre">
          <code>{codeLines.join('\n')}</code>
        </pre>
      );
      continue;
    }

    // Blank line
    if (!line.trim()) {
      i++;
      continue;
    }

    // Headings
    const hMatch = line.match(/^(#{1,3})\s+(.+)$/);
    if (hMatch) {
      const lvl = hMatch[1].length;
      const content = renderInline(hMatch[2]);
      if (lvl === 1) blocks.push(<h1 key={key++} className="ex-nb-md-h1">{content}</h1>);
      else if (lvl === 2) blocks.push(<h2 key={key++} className="ex-nb-md-h2">{content}</h2>);
      else blocks.push(<h3 key={key++} className="ex-nb-md-h3">{content}</h3>);
      i++;
      continue;
    }

    // Blockquote
    if (line.trimStart().startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trimStart().startsWith('>')) {
        quoteLines.push(lines[i].replace(/^\s*>\s?/, ''));
        i++;
      }
      blocks.push(
        <blockquote key={key++} className="ex-nb-md-quote">
          {renderInline(quoteLines.join(' '))}
        </blockquote>
      );
      continue;
    }

    // Unordered list
    if (/^\s*[-*]\s+/.test(line)) {
      const items: React.ReactNode[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        items.push(<li key={items.length}>{renderInline(lines[i].replace(/^\s*[-*]\s+/, ''))}</li>);
        i++;
      }
      blocks.push(<ul key={key++} className="ex-nb-md-list">{items}</ul>);
      continue;
    }

    // Ordered list
    if (/^\s*\d+\.\s+/.test(line)) {
      const items: React.ReactNode[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(<li key={items.length}>{renderInline(lines[i].replace(/^\s*\d+\.\s+/, ''))}</li>);
        i++;
      }
      blocks.push(<ol key={key++} className="ex-nb-md-list">{items}</ol>);
      continue;
    }

    // Paragraph (gather contiguous non-special lines)
    const para: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].trimStart().startsWith('```') &&
      !lines[i].trimStart().startsWith('>') &&
      !/^(#{1,3})\s+/.test(lines[i]) &&
      !/^\s*[-*]\s+/.test(lines[i]) &&
      !/^\s*\d+\.\s+/.test(lines[i])
    ) {
      para.push(lines[i]);
      i++;
    }
    blocks.push(
      <p key={key++} className="ex-nb-md-p">
        {renderInline(para.join(' '))}
      </p>
    );
  }

  if (blocks.length === 0) {
    return (
      <div className="ex-nb-md-empty">
        Double-click to add Markdown documentation…
      </div>
    );
  }

  return <div className="ex-nb-md-rendered">{blocks}</div>;
};
