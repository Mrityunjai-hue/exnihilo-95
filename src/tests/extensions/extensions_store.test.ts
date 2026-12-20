import { describe, expect, it } from 'vitest';
import { buildDefaultExtensionsState } from '../../extensions/useExtensionsStore';
import { EXTENSION_CATALOG } from '../../extensions/registry';
import { formatAsJsonLines, formatAsMarkdown, formatAsSqlInserts } from '../../extensions/packs/exportPack';

describe('extensions registry & export pack', () => {
  it('pre-installs core themes and existing Studio modules without duplicates', () => {
    const ids = EXTENSION_CATALOG.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);

    const defaults = buildDefaultExtensionsState();
    expect(defaults.installed['exnihilo.theme-calm-dark']?.enabled).toBe(true);
    expect(defaults.installed['exnihilo.theme-clean-light']?.enabled).toBe(true);
    expect(defaults.installed['exnihilo.erd']?.enabled).toBe(true);
    expect(defaults.installed['exnihilo.arena']?.enabled).toBe(true);
    expect(defaults.installed['exnihilo.noir']?.enabled).toBe(true);
    // Optional themes & add-ons start uninstalled
    expect(defaults.installed['exnihilo.theme-tokyo-night']).toBeUndefined();
    expect(defaults.installed['exnihilo.export-pack']).toBeUndefined();
  });

  it('formats Markdown, SQL INSERTs, and JSONL exports accurately', () => {
    const cols = ['id', 'name'];
    const rows = [[1, "O'Brien"], [2, null]];
    expect(formatAsMarkdown(cols, rows)).toContain('| 1 | O\'Brien |');
    expect(formatAsSqlInserts(cols, rows, 'users')).toContain("INSERT INTO \"users\" (\"id\", \"name\") VALUES (1, 'O''Brien');");
    expect(formatAsSqlInserts(cols, rows, 'users')).toContain('NULL');
    expect(JSON.parse(formatAsJsonLines(cols, rows).split('\n')[0])).toEqual({ id: 1, name: "O'Brien" });
  });
});
