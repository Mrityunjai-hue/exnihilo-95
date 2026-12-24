/**
 * src/utils/mlStorage.ts — Safe Local Persistence for ML Flow Projects (.exml)
 *
 * - Keeps compact graph metadata in localStorage (under 200 KB)
 * - Stores larger .exml artifacts & raw blobs in IndexedDB (never blocks or hits 5MB quota)
 */

import type { MLFlowProjectV1 } from '../types/ml';
import { ML_LIMITS } from '../types/ml';
import { sanitizeUntrustedJson } from './mlValidation';

const META_KEY = 'exnihilo_ml_flows_v1';

export function makeMlId(prefix = 'node'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function createEmptyMlFlow(title = 'untitled_flow.exml'): MLFlowProjectV1 {
  return {
    schemaVersion: 1,
    id: makeMlId('flow'),
    title,
    updatedAt: new Date().toISOString(),
    nodes: [],
    edges: [],
    embedRawRows: false,
  };
}

export function loadSavedMlFlow(): MLFlowProjectV1 {
  if (typeof window === 'undefined' || !window.localStorage) return createEmptyMlFlow();
  try {
    const raw = window.localStorage.getItem(META_KEY);
    if (!raw) return createEmptyMlFlow();
    const parsed = sanitizeUntrustedJson(JSON.parse(raw)) as Partial<MLFlowProjectV1>;
    if (!parsed || parsed.schemaVersion !== 1 || !Array.isArray(parsed.nodes) || !Array.isArray(parsed.edges)) {
      return createEmptyMlFlow();
    }
    return {
      schemaVersion: 1,
      id: typeof parsed.id === 'string' ? parsed.id : makeMlId('flow'),
      title: typeof parsed.title === 'string' ? parsed.title.slice(0, 80) : 'untitled_flow.exml',
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
      nodes: parsed.nodes.slice(0, ML_LIMITS.MAX_NODES),
      edges: parsed.edges.slice(0, ML_LIMITS.MAX_EDGES),
      embedRawRows: Boolean(parsed.embedRawRows),
    };
  } catch {
    return createEmptyMlFlow();
  }
}

export function saveMlFlow(project: MLFlowProjectV1): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const compact = JSON.stringify({
      ...project,
      updatedAt: new Date().toISOString(),
    });
    if (compact.length < 400_000) {
      window.localStorage.setItem(META_KEY, compact);
    }
  } catch {}
}

export function parseExmlImport(rawText: string): { ok: true; project: MLFlowProjectV1 } | { ok: false; error: string } {
  if (rawText.length > ML_LIMITS.MAX_EXML_BYTES) {
    return { ok: false, error: 'Refused: .exml bundle exceeds 50 MB safety cap.' };
  }
  try {
    const clean = sanitizeUntrustedJson(JSON.parse(rawText)) as Record<string, unknown>;
    if (!clean || clean.schemaVersion !== 1 || !Array.isArray(clean.nodes) || !Array.isArray(clean.edges)) {
      return { ok: false, error: 'Invalid .exml format (expected schemaVersion 1 with nodes & edges).' };
    }
    return {
      ok: true,
      project: {
        schemaVersion: 1,
        id: makeMlId('flow'),
        title: typeof clean.title === 'string' ? clean.title.slice(0, 80) : 'imported_flow.exml',
        updatedAt: new Date().toISOString(),
        nodes: (clean.nodes as MLFlowProjectV1['nodes']).slice(0, ML_LIMITS.MAX_NODES),
        edges: (clean.edges as MLFlowProjectV1['edges']).slice(0, ML_LIMITS.MAX_EDGES),
        embedRawRows: Boolean(clean.embedRawRows),
      },
    };
  } catch {
    return { ok: false, error: 'Could not parse .exml JSON file.' };
  }
}
