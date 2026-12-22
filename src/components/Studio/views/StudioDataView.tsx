'use client';

/**
 * StudioDataView.tsx — Native Data, Starter Worlds, File Import & Time-Travel Snapshots Hub
 */

import React, { useCallback, useEffect, useState } from 'react';
import { STARTER_WORLDS, type StarterWorld } from '../../../data/starterWorlds';
import type { TableEntryDTO } from '../../../engine/worker/catalogAdapter';
import { sqlWorkerClient } from '../../../engine/worker/SQLWorkerClient';
import {
  listDatabaseSnapshots,
  saveDatabaseSnapshot,
  loadDatabaseSnapshot,
  deleteDatabaseSnapshot,
  type DatabaseSnapshot,
} from '../../../hooks/useWorkspaceStorage';
import {
  StudioBadge,
  StudioButton,
  StudioCard,
  StudioEmptyState,
  StudioInput,
} from '../ui';

export interface StudioDataViewProps {
  tables: TableEntryDTO[];
  extraWorlds?: StarterWorld[];
  onLoadWorld: (world: StarterWorld) => void;
  onTriggerImport: () => void;
  onQueryTable: (tableName: string) => void;
  onDropTable?: (table: TableEntryDTO) => void;
  onRefreshCatalog: () => void;
  onNotice: (msg: string) => void;
}

export const StudioDataView: React.FC<StudioDataViewProps> = ({
  tables,
  extraWorlds = [],
  onLoadWorld,
  onTriggerImport,
  onQueryTable,
  onDropTable,
  onRefreshCatalog,
  onNotice,
}) => {
  const [snapshots, setSnapshots] = useState<DatabaseSnapshot[]>([]);
  const [snapName, setSnapName] = useState('');
  const [busy, setBusy] = useState(false);

  const loadSnaps = useCallback(async () => {
    try {
      setSnapshots(await listDatabaseSnapshots());
    } catch {}
  }, []);

  useEffect(() => {
    loadSnaps();
  }, [loadSnaps]);

  const handleSaveSnapshot = async () => {
    const label = snapName.trim() || `Checkpoint ${new Date().toLocaleTimeString()}`;
    setBusy(true);
    try {
      const bin = await sqlWorkerClient.exportDatabaseBinary();
      if (!bin) {
        onNotice('No database state available to snapshot yet.');
        return;
      }
      await saveDatabaseSnapshot(label, bin, tables.length);
      setSnapName('');
      await loadSnaps();
      onNotice(`Saved snapshot "${label}"`);
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Failed to save snapshot');
    } finally {
      setBusy(false);
    }
  };

  const handleRestore = async (snap: DatabaseSnapshot) => {
    setBusy(true);
    try {
      const data = await loadDatabaseSnapshot(snap.id);
      if (!data || !data.binary) return;
      await sqlWorkerClient.importSqliteBinary(data.binary);
      onRefreshCatalog();
      onNotice(`Restored snapshot "${snap.name}"`);
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Restore failed');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteSnap = async (snap: DatabaseSnapshot) => {
    await deleteDatabaseSnapshot(snap.id);
    await loadSnaps();
    onNotice(`Deleted snapshot "${snap.name}"`);
  };

  const handleExportDb = async () => {
    try {
      const bin = await sqlWorkerClient.exportDatabaseBinary();
      if (!bin) return;
      const copy = new Uint8Array(bin.byteLength);
      copy.set(bin);
      const blob = new Blob([copy.buffer], { type: 'application/x-sqlite3' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'exnihilo-workspace.sqlite';
      a.click();
      URL.revokeObjectURL(url);
      onNotice('Exported exnihilo-workspace.sqlite');
    } catch {}
  };

  return (
    <div className="ex-view">
      <div className="ex-view-header">
        <div>
          <div className="ex-view-title">Data, Starter Worlds & Snapshots</div>
          <div className="ex-view-subtitle">
            Import local CSV/TSV/JSON/SQLite files, load curated schemas, or save time-travel checkpoints
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <StudioButton size="sm" variant="secondary" onClick={handleExportDb}>
            Export .sqlite
          </StudioButton>
          <StudioButton size="sm" variant="primary" onClick={onTriggerImport}>
            Import File
          </StudioButton>
        </div>
      </div>

      <div className="ex-view-scroll" style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
        {/* Starter Worlds */}
        <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--ex-text-primary)' }}>Starter Worlds</div>
          <div className="ex-grid-cards">
            {[...STARTER_WORLDS, ...extraWorlds].map((w) => (
              <StudioCard key={w.id} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--ex-text-primary)' }}>{w.label}</span>
                  <StudioBadge tone="info">{w.tables.length} tables</StudioBadge>
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--ex-text-muted)', lineHeight: 1.5 }}>{w.summary}</div>
                <div>
                  <StudioButton size="sm" variant="secondary" onClick={() => onLoadWorld(w)}>
                    Load World
                  </StudioButton>
                </div>
              </StudioCard>
            ))}
          </div>
        </section>

        {/* Active Tables */}
        <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--ex-text-primary)' }}>
            Active Tables ({tables.length})
          </div>
          {tables.length === 0 ? (
            <StudioCard>
              <StudioEmptyState title="No tables loaded yet" description="Query any table name in Studio or load a Starter World above." />
            </StudioCard>
          ) : (
            <StudioCard padded={false}>
              <div className="ex-table-scroll-x">
                <table className="ex-table">
                  <thead>
                    <tr>
                      <th>Table</th>
                      <th className="is-num">Columns</th>
                      <th className="is-num">Rows</th>
                      <th className="is-num">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tables.map((t) => (
                      <tr key={t.tableName}>
                        <td style={{ fontWeight: 500, color: 'var(--ex-text-primary)' }}>{t.tableName}</td>
                        <td className="is-num">{t.columns.length}</td>
                        <td className="is-num">{t.rowCount ?? 0}</td>
                        <td className="is-num">
                          <div style={{ display: 'inline-flex', gap: 6 }}>
                            <StudioButton size="sm" variant="ghost" onClick={() => onQueryTable(t.tableName)}>
                              Open in Studio
                            </StudioButton>
                            {onDropTable && (
                              <StudioButton size="sm" variant="danger" onClick={() => onDropTable(t)}>
                                Delete
                              </StudioButton>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </StudioCard>
          )}
        </section>

        {/* Time-Travel Snapshots */}
        <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--ex-text-primary)' }}>Time-Travel Snapshots</div>
          <div style={{ display: 'flex', gap: 8, maxWidth: 480 }}>
            <StudioInput
              placeholder="Checkpoint name (e.g. Before migration)"
              value={snapName}
              onChange={(e) => setSnapName(e.target.value)}
              style={{ flex: 1 }}
            />
            <StudioButton variant="primary" size="sm" onClick={handleSaveSnapshot} disabled={busy}>
              Save Snapshot
            </StudioButton>
          </div>

          {snapshots.length === 0 ? (
            <div style={{ fontSize: 12.5, color: 'var(--ex-text-muted)' }}>No checkpoints saved yet.</div>
          ) : (
            <StudioCard padded={false}>
              <div className="ex-table-scroll-x">
                <table className="ex-table">
                  <thead>
                    <tr>
                      <th>Snapshot</th>
                      <th>Created</th>
                      <th className="is-num">Tables</th>
                      <th className="is-num">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {snapshots.map((s) => (
                      <tr key={s.id}>
                        <td style={{ fontWeight: 500, color: 'var(--ex-text-primary)' }}>{s.name}</td>
                        <td style={{ color: 'var(--ex-text-muted)' }}>{new Date(s.timestamp).toLocaleString()}</td>
                        <td className="is-num">{s.tablesCount}</td>
                        <td className="is-num">
                          <div style={{ display: 'inline-flex', gap: 6 }}>
                            <StudioButton size="sm" variant="secondary" onClick={() => handleRestore(s)} disabled={busy}>
                              Restore
                            </StudioButton>
                            <StudioButton size="sm" variant="ghost" onClick={() => handleDeleteSnap(s)}>
                              Delete
                            </StudioButton>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </StudioCard>
          )}
        </section>
      </div>
    </div>
  );
};
