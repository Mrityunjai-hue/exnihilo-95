'use client';

/**
 * useCatalog.ts — Single Reactive Hook for Authoritative Worker Table Catalog
 * Subscribes to sqlWorkerClient.onCatalogChange via useSyncExternalStore so
 * Mobile Tabs, Desktop SchemaTree, ERDViewer, and Autocomplete never drift.
 */

import { useSyncExternalStore, useCallback } from 'react';
import { sqlWorkerClient } from '../engine/worker/SQLWorkerClient';
import type { CatalogSnapshotDTO } from '../engine/worker/catalogAdapter';

const subscribe = (onStoreChange: () => void) => sqlWorkerClient.onCatalogChange(onStoreChange);
const getSnapshot = (): CatalogSnapshotDTO => sqlWorkerClient.getCatalogSnapshot();
const SERVER_SNAPSHOT: CatalogSnapshotDTO = {
  databases: ['default'],
  tables: [],
  views: [],
  routines: [],
  triggers: [],
  version: 0,
};
const getServerSnapshot = (): CatalogSnapshotDTO => SERVER_SNAPSHOT;

export function useCatalog() {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const refresh = useCallback(async () => {
    return sqlWorkerClient.getCatalog();
  }, []);

  return {
    snapshot,
    tables: snapshot.tables,
    views: snapshot.views ?? [],
    routines: snapshot.routines ?? [],
    triggers: snapshot.triggers ?? [],
    databases: snapshot.databases,
    version: snapshot.version,
    refresh,
  };
}
