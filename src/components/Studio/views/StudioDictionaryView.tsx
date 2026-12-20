'use client';

/**
 * StudioDictionaryView.tsx — Native SQL Reference & Dialect Dictionary
 *
 * Uses `SQL_DICTIONARY_ITEMS` with custom StudioDropdown filters and 1-click Try in Studio.
 */

import React, { useMemo, useState } from 'react';
import {
  SQL_DICTIONARY_ITEMS,
  type CommandCategory,
  type DialectName,
} from '../../../data/dialectCommands';
import {
  StudioBadge,
  StudioButton,
  StudioCard,
  StudioDropdown,
  StudioEmptyState,
  StudioInput,
} from '../ui';

export interface StudioDictionaryViewProps {
  onTryInStudio: (sql: string, title?: string) => void;
}

const DIALECT_OPTS: { value: 'All' | DialectName; label: string }[] = [
  { value: 'All', label: 'All Dialects' },
  { value: 'PostgreSQL', label: 'PostgreSQL' },
  { value: 'MySQL', label: 'MySQL' },
  { value: 'SQLite', label: 'SQLite' },
  { value: 'TransactSQL', label: 'SQL Server (T-SQL)' },
];

export const StudioDictionaryView: React.FC<StudioDictionaryViewProps> = ({
  onTryInStudio,
}) => {
  const [query, setQuery] = useState('');
  const [dialectFilter, setDialectFilter] = useState<'All' | DialectName>('All');
  const [categoryFilter, setCategoryFilter] = useState<'All' | CommandCategory>('All');

  const categories = useMemo(() => {
    const set = new Set<CommandCategory>();
    for (const item of SQL_DICTIONARY_ITEMS) set.add(item.category);
    return [{ value: 'All' as const, label: 'All Categories' }, ...Array.from(set).map((c) => ({ value: c, label: c }))];
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return SQL_DICTIONARY_ITEMS.filter((item) => {
      if (dialectFilter !== 'All' && !item.dialects.includes(dialectFilter)) return false;
      if (categoryFilter !== 'All' && item.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        item.command.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.syntax.toLowerCase().includes(q)
      );
    });
  }, [query, dialectFilter, categoryFilter]);

  return (
    <div className="ex-view">
      <div className="ex-view-header">
        <div>
          <div className="ex-view-title">SQL Dictionary</div>
          <div className="ex-view-subtitle">
            {filtered.length} of {SQL_DICTIONARY_ITEMS.length} commands across PostgreSQL, MySQL, SQLite, and T-SQL
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <StudioInput
            placeholder="Search commands or syntax…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            style={{ width: 210 }}
          />
          <StudioDropdown value={dialectFilter} options={DIALECT_OPTS} onChange={setDialectFilter} ariaLabel="Filter dialect" />
          <StudioDropdown value={categoryFilter} options={categories} onChange={setCategoryFilter} ariaLabel="Filter category" align="right" menuWidth={220} />
        </div>
      </div>

      <div className="ex-view-scroll">
        {filtered.length === 0 ? (
          <StudioEmptyState title="No matching commands" description="Try clearing the search query or dialect filter." />
        ) : (
          <div className="ex-grid-cards">
            {filtered.map((item) => (
              <StudioCard key={item.id} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--ex-text-primary)', fontFamily: 'var(--ex-font-mono)' }}>
                    {item.command}
                  </span>
                  <StudioBadge tone={item.status === 'supported' ? 'success' : 'warning'}>
                    {item.status === 'supported' ? 'Supported' : 'Planned'}
                  </StudioBadge>
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--ex-text-secondary)', lineHeight: 1.5 }}>
                  {item.description}
                </div>
                <pre className="ex-code-block" style={{ fontSize: 11 }}>{item.syntax}</pre>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, marginTop: 'auto' }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                    <StudioBadge>{item.category}</StudioBadge>
                  </div>
                  <StudioButton
                    size="sm"
                    variant="secondary"
                    onClick={() => onTryInStudio(item.example, `${item.command.toLowerCase().replace(/\s+/g, '_')}.sql`)}
                  >
                    Try in Studio
                  </StudioButton>
                </div>
              </StudioCard>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
