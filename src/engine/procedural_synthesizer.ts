/**
 * procedural_synthesizer.ts — Dynamic Contextual Schema Synthesizer
 *
 * For unknown or novel database table names outside pre-configured catalogs,
 * synthesizes an authentic, domain-appropriate relational schema based on
 * entity morphology, syntactic roles, and contextual archetypes.
 */

import { fakerEN as faker } from '@faker-js/faker';
import { DomainColumnSpec } from './domain_catalog_data';
import { NormalizedTableInfo } from './morphology';
import { generateContextualSchema, resolveOmniDomainSchema } from './omni_domain_classifier';

/**
 * Matches structural database table archetypes (Audit/Event Logs, Sensor Telemetry,
 * and Many-to-Many Bridge tables) before falling back to entity synthesis.
 */
export function synthesizeStructuralArchetype(info: NormalizedTableInfo): DomainColumnSpec[] | null {
  const { cleanedName, tokens } = info;

  // ── Archetype 1: Event / Audit / Log / History ─────────────────────────────
  const logTokens = ['log', 'event', 'audit', 'history', 'activity', 'tracking'];
  const isEventLog = tokens.length >= 2 && tokens.some((t) => logTokens.includes(t));
  if (isEventLog) {
    const parentEntity = tokens.find((t) => !logTokens.includes(t)) || 'system';
    return [
      { name: 'id', logicalType: 'INTEGER', isPrimaryKey: true, fakerGenerator: () => 1 },
      { name: `${parentEntity}_id`, logicalType: 'INTEGER', isForeignKey: true, references: { table: `${parentEntity}s`, column: 'id' }, fakerGenerator: () => faker.number.int({ min: 1, max: 20 }) },
      { name: 'event_type', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement([`${parentEntity}_created`, `${parentEntity}_updated`, `${parentEntity}_verified`, `${parentEntity}_archived`]) },
      { name: 'status', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['SUCCESS', 'PENDING', 'WARNING', 'FAILED']) },
      { name: 'summary', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement([`${parentEntity} state synchronized`, `Automated validation completed`, `Schema check passed`, `Policy rule applied`]) },
      { name: 'recorded_at', logicalType: 'TIMESTAMP', fakerGenerator: () => faker.date.recent({ days: 20 }).toISOString().replace('T', ' ').substring(0, 19) },
    ];
  }

  // ── Archetype 2: Sensor / Metric / Telemetry ───────────────────────────────
  const metricTokens = ['metric', 'reading', 'telemetry', 'sensor', 'measurement', 'signal', 'gauge'];
  const isMetric = tokens.some((t) => metricTokens.includes(t));
  if (isMetric) {
    const device = tokens.find((t) => !metricTokens.includes(t)) || 'sensor';
    return [
      { name: 'id', logicalType: 'INTEGER', isPrimaryKey: true, fakerGenerator: () => 1 },
      { name: `${device}_id`, logicalType: 'VARCHAR', fakerGenerator: () => `${device.slice(0, 4).toUpperCase()}-${faker.string.numeric(4)}` },
      { name: 'metric_name', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['temperature_c', 'pressure_kpa', 'voltage_v', 'vibration_hz', 'humidity_pct', 'load_factor']) },
      { name: 'value', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: 12.0, max: 98.5, fractionDigits: 2 }).toFixed(2)) },
      { name: 'quality_score', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: 0.85, max: 1.0, fractionDigits: 3 }).toFixed(3)) },
      { name: 'recorded_at', logicalType: 'TIMESTAMP', fakerGenerator: () => faker.date.recent({ days: 14 }).toISOString().replace('T', ' ').substring(0, 19) },
    ];
  }

  // ── Archetype 3: Many-to-Many Bridge Table ────────────────────────────────
  const isExplicitBridge =
    tokens.some((t) => ['bridge', 'mapping', 'rel', 'relation', 'link', 'junction', 'xref'].includes(t)) ||
    cleanedName.includes('_to_') ||
    cleanedName.includes('_has_') ||
    (tokens.length === 2 &&
      ['user', 'student', 'role', 'group', 'tag', 'permission', 'author', 'book', 'project', 'team'].includes(tokens[0]) &&
      ['role', 'course', 'tag', 'group', 'permission', 'member', 'category', 'label'].includes(tokens[1]));

  if (isExplicitBridge) {
    const bridgeStop = new Set(['to', 'has', 'bridge', 'mapping', 'rel', 'relation', 'link', 'junction', 'xref']);
    const entities = tokens.filter((t) => !bridgeStop.has(t));
    const ent1 = entities[0] || 'entity_a';
    const ent2 = entities[1] || 'entity_b';
    return [
      { name: 'id', logicalType: 'INTEGER', isPrimaryKey: true, fakerGenerator: () => 1 },
      { name: `${ent1}_id`, logicalType: 'INTEGER', isForeignKey: true, references: { table: `${ent1}s`, column: 'id' }, fakerGenerator: () => faker.number.int({ min: 1, max: 20 }) },
      { name: `${ent2}_id`, logicalType: 'INTEGER', isForeignKey: true, references: { table: `${ent2}s`, column: 'id' }, fakerGenerator: () => faker.number.int({ min: 1, max: 20 }) },
      { name: 'assignment_role', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['PRIMARY', 'SECONDARY', 'MEMBER', 'COLLABORATOR']) },
      { name: 'is_active', logicalType: 'BOOLEAN', fakerGenerator: () => faker.helpers.arrayElement([true, true, false]) },
      { name: 'assigned_at', logicalType: 'TIMESTAMP', fakerGenerator: () => faker.date.recent({ days: 30 }).toISOString().replace('T', ' ').substring(0, 19) },
    ];
  }

  return null;
}

export function synthesizeProceduralSchema(info: NormalizedTableInfo): DomainColumnSpec[] {
  const structural = synthesizeStructuralArchetype(info);
  if (structural) return structural;

  const { cleanedName, singularName, tokens } = info;
  const strict = resolveOmniDomainSchema(singularName || cleanedName, true);
  if (strict) return strict;

  return generateContextualSchema(singularName || cleanedName, tokens);
}
