import { describe, expect, it } from 'vitest';
import {
  appendHistoryEntry,
  MAX_HISTORY_ENTRIES,
  sanitizeWorkbenchState,
} from '../../utils/workbenchStorage';

describe('workbenchStorage', () => {
  it('sanitizes corrupt or out-of-range persisted workbench payloads', () => {
    const clean = sanitizeWorkbenchState({
      schemaVersion: 2,
      sidebarWidth: 9999,
      editorPct: -10,
      splitPct: 120,
      fontSize: 99,
      groups: [],
      queryHistory: [],
    });
    expect(clean.sidebarWidth).toBe(420);
    expect(clean.editorPct).toBe(22);
    expect(clean.splitPct).toBe(75);
    expect(clean.fontSize).toBe(20);
    expect(clean.groups.length).toBe(1);
    expect(clean.groups[0].tabs.length).toBe(1);
  });

  it('deduplicates, preserves pinned entries, and caps history at 50', () => {
    let history = appendHistoryEntry([], {
      sql: 'SELECT 1;',
      dialect: 'PostgreSQL',
      execMs: 5,
      rowCount: 1,
      ok: true,
    });
    history[0].pinned = true;
    for (let i = 0; i < 65; i++) {
      history = appendHistoryEntry(history, {
        sql: `SELECT ${i + 2};`,
        dialect: 'SQLite',
        execMs: 3,
        rowCount: 1,
        ok: true,
      });
    }
    expect(history.length).toBe(MAX_HISTORY_ENTRIES);
    expect(history[0].sql).toBe('SELECT 1;');
    expect(history[0].pinned).toBe(true);
  });
});
