import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { tokenizeSql } from '../../utils/sqlTokenizer';
import { shouldDismissSheetSwipe } from '../../components/Common/ResponsiveSheet';
import { AiThinkingArtifact } from '../../components/Common/AiThinkingArtifact';
import {
  AppIcon,
  type AppIconId,
  ChatArtifactIcon,
  CopilotPrismIcon,
  DialectBadgeMark,
  KernelSiliconIcon,
  KeyArtifactIcon,
  TablesArtifactIcon,
} from '../../components/Brand/ExIcons';

describe('Custom UI Artifacts & Mobile/Desktop UX Helpers', () => {
  it('tokenizes SQL syntax elements accurately for bubble highlighting', () => {
    const tokens = tokenizeSql("SELECT name, 42 FROM orders WHERE status != 'shipped';");
    expect(tokens.some((t) => t.kind === 'keyword' && t.text === 'SELECT')).toBe(true);
    expect(tokens.some((t) => t.kind === 'number' && t.text === '42')).toBe(true);
    expect(tokens.some((t) => t.kind === 'operator' && t.text === '!=')).toBe(true);
    expect(tokens.some((t) => t.kind === 'string' && t.text === "'shipped'")).toBe(true);
  });

  it('evaluates swipe-to-dismiss thresholds cleanly by distance or flick velocity', () => {
    expect(shouldDismissSheetSwipe(40, 0.1)).toBe(false);
    expect(shouldDismissSheetSwipe(96, 0.0)).toBe(true);
    expect(shouldDismissSheetSwipe(36, 0.6)).toBe(true);
    expect(shouldDismissSheetSwipe(-20, -0.5)).toBe(false);
  });

  it('renders custom SVG vector icons cleanly without raw OS emoji characters', () => {
    const iconsHtml = renderToStaticMarkup(
      React.createElement(
        'div',
        null,
        React.createElement(ChatArtifactIcon),
        React.createElement(TablesArtifactIcon),
        React.createElement(KeyArtifactIcon),
        React.createElement(CopilotPrismIcon),
        React.createElement(KernelSiliconIcon),
        React.createElement(DialectBadgeMark, { dialect: 'SQLite' }),
        React.createElement(DialectBadgeMark, { dialect: 'MySQL' }),
        React.createElement(DialectBadgeMark, { dialect: 'PostgreSQL' }),
        React.createElement(DialectBadgeMark, { dialect: 'SSMS' })
      )
    );
    expect(iconsHtml).toContain('<svg');
    expect(iconsHtml).not.toMatch(/[💬🗄️🔑💾✨🪶🐬🐘🏢]/u);
  });

  it('renders animated AI Thinking & SQLite Matrix artifacts with readable reasoning labels', () => {
    const aiHtml = renderToStaticMarkup(
      React.createElement(AiThinkingArtifact, { mode: 'ai', dialect: 'PostgreSQL' })
    );
    expect(aiHtml).toContain('Gemini Copilot Reasoning');
    expect(aiHtml).toContain('PostgreSQL');
    expect(aiHtml).toContain('ex-orbit-cw');

    const sqlHtml = renderToStaticMarkup(
      React.createElement(AiThinkingArtifact, { mode: 'sql' })
    );
    expect(sqlHtml).toContain('SQLite WASM Kernel');
    expect(sqlHtml).toContain('<rect');
  });

  it('renders unified smooth squircle AppIcon tiles and inline marks across desktop & taskbar IDs', () => {
    const desktopIds: AppIconId[] = ['ide', 'copilot', 'erd', 'detective', 'crt', 'cookies', 'network', 'recycle'];
    const html = renderToStaticMarkup(
      React.createElement(
        'div',
        null,
        ...desktopIds.map((id) => React.createElement(AppIcon, { key: `tile-${id}`, id, variant: 'tile' })),
        ...desktopIds.map((id) => React.createElement(AppIcon, { key: `inline-${id}`, id, variant: 'inline' }))
      )
    );
    expect(html).toContain('rx="9.5"');
    expect(html).toContain('ex-tile-ide');
    expect(html).not.toMatch(/[📺🍪📟🌐🕵️🗄️🚀🗑️]/u);
  });
});
