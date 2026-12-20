/**
 * generator.ts — Phase 4: Synthetic Data Generation
 *
 * Implements spec Section 3.4 completely:
 *  - Type-appropriate synthetic data generation using @faker-js/faker
 *  - Name heuristics for realistic domain-specific values (email, name, price, status, dates, etc.)
 *  - Deterministic seeding per table name for reproducibility
 *  - Strict referential integrity enforcement using Phase 3 dependency graph & parent key pools
 *  - Match ratio logic:
 *      * INNER JOIN: 100% match from parent PK pool
 *      * LEFT JOIN / RIGHT JOIN: ~80–85% match, ~15–20% orphan (NULL / non-existent)
 *      * Self-joins: hierarchical tree with root manager = NULL
 *      * Composite keys: samples row tuples from the exact same parent row
 *  - Configurable row caps (default 20 rows/table) and identifier sanitization
 */

import { fakerEN as faker } from '@faker-js/faker';
import { TableSchema, ColumnDef, LogicalType } from './inference';
import { ForeignKeyRelationship, TableGenerationPlan } from './relationships';
import { resolveDomainSchema, inferFakerFromColumnName } from './domain_dictionary';
import { inferColumnIntelligence } from './column_intelligence';
import { correlateRow, reconcileCrossTableInvariants } from './row_correlator';
import type { ColumnPredicateConstraint, PredicateExtractionResult } from './predicate_extractor';

// ── Configuration Options ─────────────────────────────────────────────────────

export interface GeneratorOptions {
  /** Maximum rows to generate per table (default: 20) */
  rowsPerTable?: number;
  /** Maximum tables allowed in session (default: 25) */
  tableCap?:     number;
  /** Global seed offset for session reproducibility (default: 42) */
  seedOffset?:   number;
  /** Extracted WHERE / HAVING / JOIN predicate constraints */
  predicates?:   PredicateExtractionResult;
}

export interface GeneratedTableData {
  tableName: string;
  schema:    TableSchema;
  columns:   string[];
  rows:      Record<string, any>[];
  /** DDL CREATE TABLE statement ready for sql.js */
  createSql: string;
  /** SQL INSERT statements ready for sql.js */
  insertSql: string[];
}

export type GeneratedDataset = Map<string, GeneratedTableData>;

// ── Deterministic String Hash for Seeding ─────────────────────────────────────

function stringToSeed(str: string, offset = 42): number {
  let hash = offset;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) - hash) + str.charCodeAt(i);
    hash |= 0; // Convert to 32bit integer
  }
  return Math.abs(hash);
}

// ── Identifier Sanitization ───────────────────────────────────────────────────

export function sanitizeIdentifier(name: string): string {
  // If valid standard SQL identifier, return as-is
  if (/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(name)) {
    return name;
  }
  // Otherwise wrap in double quotes for SQLite
  return `"${name.replace(/"/g, '""')}"`;
}

// ── Heuristic Value Generators ────────────────────────────────────────────────

const HONORIFIC_TABLES_RE = /doctor|physician|surgeon|clinic|hospital|vet|veterinar|professor|faculty|academic|dentist|therapist|psychiatr/;

function generateCleanPersonName(tableName: string): string {
  const t = tableName.toLowerCase();
  if (HONORIFIC_TABLES_RE.test(t)) return faker.person.fullName();
  return `${faker.person.firstName()} ${faker.person.lastName()}`;
}

function generateVarchar(colName: string, tableName: string): string {
  const n = colName.toLowerCase();
  const t = tableName.toLowerCase();

  if (n === 'email' || n.endsWith('_email')) return faker.internet.email();
  if (n === 'first_name' || n === 'firstname') return faker.person.firstName();
  if (n === 'last_name' || n === 'lastname') return faker.person.lastName();

  if (n === 'name' || n.endsWith('_name')) {
    if (t.includes('cust') || t.includes('user') || t.includes('emp') || t.includes('person') || t.includes('lead') || t.includes('contact') || t.includes('patient') || t.includes('doctor') || t.includes('author') || t.includes('driver') || t.includes('buyer') || t.includes('seller') || t.includes('member') || t.includes('student') || t.includes('client')) {
      return generateCleanPersonName(tableName);
    }
    if (t.includes('heart') || t.includes('cardio') || t.includes('organ') || t.includes('lung') || t.includes('tissue') || t.includes('cell') || t.includes('anatomy') || t.includes('medical')) {
      return faker.helpers.arrayElement([
        'Left Ventricular Wall', 'Myocardial Complex', 'Aortic Arch Root', 'Sinus Node Cluster',
        'Mitral Valve Apparatus', 'Coronary Vessel Branch', 'Pericardial Sac Segment', 'Endocardial Endothelium'
      ]);
    }
    if (t.includes('revenue') || t.includes('income') || t.includes('earnings') || t.includes('ledger') || t.includes('budget') || t.includes('finance') || t.includes('fiscal') || t.includes('sales')) {
      return faker.helpers.arrayElement([
        'Enterprise SaaS ARR', 'Direct Marketplace Fees', 'Recurring Platform Subscription',
        'Professional Deployment Services', 'Wholesale API Royalty', 'Commercial Cloud Licensing',
        'Corporate Annual Retainer', 'Transactional Gateway Spread'
      ]);
    }
    if (t.includes('earth') || t.includes('planet') || t.includes('geology') || t.includes('terrain') || t.includes('crust') || t.includes('continent') || t.includes('land')) {
      return faker.helpers.arrayElement([
        'Continental Lithosphere', 'Oceanic Crust Section', 'Mantle Transition Zone',
        'Sedimentary Basin Unit', 'Tectonic Boundary Ridge', 'Geothermal Hydrothermal Field',
        'Stratospheric Shield Layer', 'Subduction Zone Arc'
      ]);
    }
    if (t.includes('museum') || t.includes('gallery') || t.includes('exhibit') || t.includes('artifact') || t.includes('monument') || t.includes('heritage')) {
      return faker.helpers.arrayElement([
        'Antiquity Sculpture Hall', 'Renaissance Masterwork Wing', 'Paleolithic Artifact Vault',
        'Ancient Maritime Gallery', 'Impressionist Fine Arts Pavilion', 'Numismatic Heritage Chamber',
        'Bronze Age Curator Repository', 'Classical Architecture Rotunda'
      ]);
    }
    if (t.includes('astro') || t.includes('space') || t.includes('galaxy') || t.includes('star') || t.includes('orbit') || t.includes('cosmos') || t.includes('nebula')) {
      return faker.helpers.arrayElement([
        'Messier Spiral Complex', 'Andromeda Stellar Cluster', 'Kepler Exoplanet Zone',
        'Orion Molecular Cloud', 'Perseus Arm Transit', 'Cygnus High-Energy Source'
      ]);
    }
    if (t.includes('pastry') || t.includes('bakery') || t.includes('patisserie')) {
      return faker.helpers.arrayElement(['Almond Croissant', 'Pain au Chocolat', 'Cardamom Bun', 'Pistachio Eclair', 'Lemon Tartlet', 'Cinnamon Brioche']);
    }
    if (n === 'item_name' || n === 'product_name' || t.includes('prod') || t.includes('item') || t.includes('sku') || t.includes('merch')) {
      return faker.commerce.productName();
    }
    if (n === 'basin_name' || t.includes('geolog') || t.includes('survey')) {
      return faker.helpers.arrayElement(['Permian Basin', 'Williston Basin', 'Cascade Margin', 'North Sea Trough', 'Andean Foreland', 'Appalachian Basin']);
    }
    if (n === 'team_or_club' || n.includes('team') || n.includes('club')) {
      return faker.helpers.arrayElement(['Apex Racing', 'Metro United', 'Northern Titans', 'Pacific Mariners', 'Royal Strikers', 'Alpine Falcons']);
    }
    if (t.includes('dept') || t.includes('department')) {
      return faker.commerce.department();
    }
    if (t.includes('comp') || t.includes('org') || t.includes('vendor') || t.includes('agency')) {
      return faker.company.name();
    }
    // Contextual domain label (zero generic #123 or sci-fi slop)
    const cleanTbl = t.replace(/[^a-zA-Z0-9]/g, '');
    const tblTitle = cleanTbl ? cleanTbl.charAt(0).toUpperCase() + cleanTbl.slice(1) : 'Entity';
    return `${faker.location.city()} ${tblTitle}`;
  }

  if (n === 'title' || n === 'job_title') return faker.person.jobTitle();
  if (n === 'phone' || n === 'phone_number' || n.endsWith('_phone')) return faker.phone.number();
  if (n === 'address' || n === 'street') return faker.location.streetAddress();
  if (n === 'city') return faker.location.city();
  if (n === 'state' || n === 'province') return faker.location.state();
  if (n === 'country') return faker.location.country();
  if (n === 'zip' || n === 'postal_code' || n === 'zipcode') return faker.location.zipCode();
  if (n === 'company' || n === 'organization') return faker.company.name();
  if (n === 'department') return faker.helpers.arrayElement(['Engineering', 'Marketing', 'Sales', 'HR', 'Finance', 'Operations', 'Support']);
  if (n === 'status') return faker.helpers.arrayElement(['active', 'pending', 'completed', 'shipped', 'cancelled', 'processing']);
  if (n === 'role') return faker.helpers.arrayElement(['admin', 'user', 'manager', 'editor', 'viewer']);
  if (n === 'type' || n === 'category') return faker.helpers.arrayElement(['standard', 'premium', 'basic', 'enterprise']);

  // Semantic stem fallbacks (zero "#123" or Latin slop; word-boundary protected so biome !== bio)
  const cleanTblPrefix = tableName.replace(/[^a-zA-Z0-9]/g, '').slice(0, 3).toUpperCase() || 'REC';
  if (/\b(desc|description|summary|bio|biography|note|notes|comment|review|detail|reason|headline)\b/.test(n)) {
    return faker.helpers.arrayElement([
      'Verified record synchronized during active cycle',
      'Standard specification reviewed for accuracy',
      'Updated entry aligned with primary schedule',
      'Validated record queued for reporting',
    ]);
  }
  if (n === 'vin' || n.endsWith('_vin')) return faker.vehicle.vin();
  if (n === 'uuid' || n.endsWith('_uuid') || n === 'guid') return faker.string.uuid();
  if (n === 'ip' || n === 'ip_address' || n.endsWith('_ip')) return faker.internet.ipv4();
  if (n.includes('phone') || n.includes('mobile') || n === 'tel') return faker.phone.number();
  if (n === 'zip' || n === 'postal_code' || n.endsWith('_zip')) return faker.location.zipCode();
  if (n === 'country' || n.endsWith('_country')) return faker.location.country();
  if (n.includes('address') || n === 'street') return faker.location.streetAddress();
  if (n === 'currency' || n.endsWith('_currency')) return faker.helpers.arrayElement(['USD', 'EUR', 'GBP', 'INR', 'JPY', 'CAD']);
  if (n.includes('license_plate') || n === 'plate_number') return `${faker.string.alpha(2).toUpperCase()}-${faker.number.int({ min: 10, max: 99 })}-${faker.string.alpha(2).toUpperCase()}-${faker.number.int({ min: 1000, max: 9999 })}`;
  if (/code|sku|ref|slug|token|serial|tag/.test(n)) {
    return `${cleanTblPrefix}-${faker.string.alphanumeric(6).toUpperCase()}`;
  }
  if (/url|link|uri|avatar|image|photo|website/.test(n)) {
    return `https://cdn.example.org/${tableName.toLowerCase().replace(/[^a-z0-9]/g, '')}/${faker.string.alphanumeric(6).toLowerCase()}`;
  }
  if (/region|zone|territory|market/.test(n)) {
    return faker.helpers.arrayElement(['North America', 'Europe West', 'Asia Pacific', 'Latin America', 'Nordics']);
  }
  if (/plan|tier|level|grade|priority/.test(n)) {
    return faker.helpers.arrayElement(['Starter', 'Standard', 'Pro', 'Enterprise']);
  }
  if (/genre|style|theme|format|mode/.test(n)) {
    return faker.helpers.arrayElement(['Classic', 'Modern', 'Editorial', 'Minimalist', 'Specialist']);
  }
  if (/lang|locale/.test(n)) {
    return faker.helpers.arrayElement(['en-US', 'en-GB', 'de-DE', 'fr-FR', 'ja-JP']);
  }
  if (/channel|source|medium|origin/.test(n)) {
    return faker.helpers.arrayElement(['Direct', 'Organic', 'Partner', 'API Sync', 'Editorial']);
  }

  const clean = colName.replace(/[_.\-]+/g, ' ').trim();
  const label = clean.split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  return `${label} ${faker.helpers.arrayElement(['Core', 'Prime', 'Standard', 'Active', 'Reserve', 'Signature'])}`;
}

function generateNumeric(colName: string, rowIndex: number): number {
  const n = colName.toLowerCase();

  if (n.includes('price') || n.includes('cost') || n.includes('amount')) {
    return faker.number.float({ min: 9.99, max: 499.99, fractionDigits: 2 });
  }
  if (n.includes('salary')) {
    return faker.number.int({ min: 45000, max: 160000 });
  }
  if (n === 'age' || n.endsWith('_age')) {
    return faker.number.int({ min: 21, max: 65 });
  }
  if (n.includes('qty') || n.includes('quantity') || n.includes('count')) {
    return faker.number.int({ min: 1, max: 20 });
  }
  if (n.includes('score') || n.includes('rating')) {
    return faker.number.float({ min: 1.0, max: 5.0, fractionDigits: 1 });
  }
  if (n.includes('balance')) {
    return faker.number.float({ min: 100.0, max: 15000.0, fractionDigits: 2 });
  }
  return faker.number.float({ min: 1.0, max: 100.0, fractionDigits: 2 });
}

function generateInteger(colName: string, rowIndex: number): number {
  const n = colName.toLowerCase();

  if (n === 'id' || n.endsWith('_pk')) {
    return rowIndex + 1; // 1, 2, 3, 4, ...
  }
  if (n.endsWith('_id')) {
    return faker.number.int({ min: 1, max: 20 });
  }
  if (n === 'age') {
    return faker.number.int({ min: 21, max: 65 });
  }
  if (n.includes('qty') || n.includes('quantity') || n.includes('count')) {
    return faker.number.int({ min: 1, max: 25 });
  }
  if (n.includes('year')) {
    return faker.number.int({ min: 2020, max: 2026 });
  }
  return faker.number.int({ min: 1, max: 1000 });
}

function generateDate(colName: string): string {
  const date = faker.date.recent({ days: 365 });
  return date.toISOString().split('T')[0]; // YYYY-MM-DD
}

function generateTimestamp(colName: string): string {
  const date = faker.date.recent({ days: 365 });
  return date.toISOString().replace('T', ' ').substring(0, 19); // YYYY-MM-DD HH:MM:SS
}

function generateBoolean(): number {
  return faker.number.int({ min: 0, max: 1 });
}

// ── Single Column Value Dispatcher ────────────────────────────────────────────

function generateScalarValue(
  col:       ColumnDef,
  tableName: string,
  rowIndex:  number,
): any {
  const cleanColName = col.name.toLowerCase();

  // Step 0: Primary Key sequential integer protection to guarantee 100% unique PKs
  if (cleanColName === 'id' || cleanColName.endsWith('_pk')) {
    return rowIndex + 1;
  }

  // Step 0.25: ENUM / SET Permitted Value Sampling
  if (col.enumValues && col.enumValues.length > 0) {
    const rawVal = col.enumValues[rowIndex % col.enumValues.length];
    return rawVal.replace(/^['"]+|['"]+$/g, '').trim();
  }

  // Step 0.5: WHERE / HAVING Predicate Literal Seeding (preserve exact literal casing for case-sensitive SQLite filters)
  if (col.predicateLiterals && col.predicateLiterals.length > 0 && (rowIndex % 2 === 0 || rowIndex < 5)) {
    return col.predicateLiterals[rowIndex % col.predicateLiterals.length];
  }

  // Step 1: Check if table matches a domain schema in DOMAIN_CATALOG
  const domainCols = resolveDomainSchema(tableName);
  if (domainCols) {
    const domainColSpec = domainCols.find(dc => dc.name.toLowerCase() === cleanColName);
    if (domainColSpec?.fakerGenerator && !domainColSpec.isPrimaryKey) {
      return domainColSpec.fakerGenerator();
    }
  }

  // Step 2: Check column keyword heuristics (returns null if no specific keyword matches)
  const heuristicFn = inferFakerFromColumnName(col.name);
  if (heuristicFn) {
    const val = heuristicFn();
    if (val !== undefined && val !== null) {
      return val;
    }
  }

  // Step 2.5: Calibrated Universal Column Intelligence (150+ types, prefix/suffix grammar)
  const intel = inferColumnIntelligence(col.name, tableName);
  if (intel) {
    const val = intel.generate(rowIndex);
    if (val !== undefined && val !== null) {
      return val;
    }
  }

  // Step 3: Type-appropriate baseline scalar generators based on logicalType
  switch (col.logicalType) {
    case 'INTEGER':   return generateInteger(col.name, rowIndex);
    case 'NUMERIC':   return generateNumeric(col.name, rowIndex);
    case 'VARCHAR':   return generateVarchar(col.name, tableName);
    case 'DATE':      return generateDate(col.name);
    case 'TIMESTAMP': return generateTimestamp(col.name);
    case 'BOOLEAN':   return generateBoolean();
    default:          return `${col.name} #${rowIndex + 1}`;
  }
}

// ── SQL DDL & INSERT Formatter ────────────────────────────────────────────────

export function generateCreateTableSql(tableName: string, columns: ColumnDef[]): string {
  const safeTable = sanitizeIdentifier(tableName);
  const colDefs = columns.map(c => {
    const safeCol = sanitizeIdentifier(c.name);
    if (c.name.toLowerCase() === 'id') {
      return `${safeCol} ${c.sqliteType} PRIMARY KEY`;
    }
    return `${safeCol} ${c.sqliteType}`;
  });

  return `CREATE TABLE ${safeTable} (\n  ${colDefs.join(',\n  ')}\n);`;
}

export function generateIndexSql(tableName: string, columns: ColumnDef[]): string[] {
  const safeTable = sanitizeIdentifier(tableName);
  const stmts: string[] = [];
  for (const c of columns) {
    const lc = c.name.toLowerCase();
    if (lc !== 'id' && (lc.endsWith('_id') || lc.endsWith('_code') || lc === 'email' || lc === 'status')) {
      const idxName = `idx_${tableName.replace(/[^a-zA-Z0-9_]/g, '_')}_${c.name.replace(/[^a-zA-Z0-9_]/g, '_')}`;
      stmts.push(`CREATE INDEX IF NOT EXISTS ${sanitizeIdentifier(idxName)} ON ${safeTable} (${sanitizeIdentifier(c.name)});`);
    }
  }
  return stmts;
}

export function generateInsertSql(
  tableName: string,
  columns:   string[],
  rows:      Record<string, any>[],
  batchSize = 50,
): string[] {
  if (rows.length === 0 || columns.length === 0) return [];
  const safeTable = sanitizeIdentifier(tableName);
  const safeCols  = columns.map(sanitizeIdentifier).join(', ');
  const size = Math.max(1, Math.min(200, batchSize));
  const stmts: string[] = [];

  for (let i = 0; i < rows.length; i += size) {
    const chunk = rows.slice(i, i + size);
    const tuples = chunk.map((row) => {
      const vals = columns.map((col) => {
        const val = row[col];
        if (val === null || val === undefined) return 'NULL';
        if (typeof val === 'number') return Number.isFinite(val) ? String(val) : 'NULL';
        if (typeof val === 'boolean') return val ? '1' : '0';
        const str = typeof val === 'object' ? JSON.stringify(val) : String(val);
        return `'${str.replace(/'/g, "''")}'`;
      });
      return `(${vals.join(', ')})`;
    });
    stmts.push(`INSERT INTO ${safeTable} (${safeCols}) VALUES ${tuples.join(', ')};`);
  }
  return stmts;
}

function generateLikeConformingString(pattern: string, rowIndex: number): string {
  const token = `item${rowIndex + 1}`;
  if (pattern.startsWith('%') && pattern.endsWith('%')) {
    return `Sample ${pattern.slice(1, -1)} ${token}`;
  }
  if (pattern.startsWith('%')) {
    return `${token}${pattern.slice(1).replace(/%/g, '')}`;
  }
  if (pattern.endsWith('%')) {
    return `${pattern.slice(0, -1).replace(/%/g, '')}${token}`;
  }
  return pattern.replace(/%/g, token).replace(/_/g, 'a');
}

function pickExclusionSafeFallback(
  col: ColumnDef,
  rowIndex: number,
  excluded: Array<string | number | boolean>
): any {
  const isExcluded = (v: any) => excluded.some((e) => String(e).toLowerCase() === String(v).toLowerCase());
  if (col.logicalType === 'INTEGER' || col.logicalType === 'NUMERIC') {
    let candidate = col.logicalType === 'INTEGER' ? 100 + rowIndex * 7 : Number((100.5 + rowIndex * 7.25).toFixed(2));
    while (isExcluded(candidate)) candidate += 11;
    return candidate;
  }
  if (col.logicalType === 'BOOLEAN') {
    return isExcluded(1) || isExcluded(true) ? 0 : 1;
  }
  const pool = ['verified_alt', 'standard_option', 'secondary_tier', 'alternate_state', 'reserve_entry'];
  for (const cand of pool) {
    if (!isExcluded(cand)) return cand;
  }
  return `alt_value_${rowIndex + 1}`;
}

function enforcePredicateConstraintsOnRow(
  row: Record<string, any>,
  tableName: string,
  schema: TableSchema,
  predicates: PredicateExtractionResult | undefined,
  rowIndex: number,
  rowsPerTable: number
): void {
  if (!predicates?.constraints) return;
  const targetMatchCount = Math.ceil(rowsPerTable * 0.55);
  const inMatchCohort = rowIndex < targetMatchCount || rowIndex % 2 === 0;

  const tblLower = tableName.toLowerCase();
  for (const col of schema.columns) {
    const colLower = col.name.toLowerCase();
    if (colLower === 'id' || colLower.endsWith('_pk')) continue;

    const c: ColumnPredicateConstraint | undefined =
      predicates.constraints[`${tblLower}.${colLower}`] || predicates.constraints[colLower];
    if (!c) continue;

    const excluded = [...(c.notEquals || []), ...(c.notInValues || [])];

    // Enforce IS NOT NULL across all rows when requested
    if (c.isNotNull && (row[col.name] === null || row[col.name] === undefined)) {
      row[col.name] = generateScalarValue(col, tableName, rowIndex);
    }

    if (inMatchCohort) {
      if (c.inValues.length > 0) {
        row[col.name] = c.inValues[rowIndex % c.inValues.length];
      } else if (c.equals.length > 0) {
        const v = c.equals[rowIndex % c.equals.length];
        row[col.name] = typeof v === 'boolean' ? (v ? 1 : 0) : v;
      } else if (c.likePatterns.length > 0) {
        row[col.name] = generateLikeConformingString(c.likePatterns[rowIndex % c.likePatterns.length], rowIndex);
      } else if (c.min || c.max) {
        const minVal = c.min?.value;
        const maxVal = c.max?.value;
        // Numeric bounds
        if (typeof minVal === 'number' || typeof maxVal === 'number') {
          const colLower = col.name.toLowerCase();
          const isAgeCol = colLower === 'age' || colLower.endsWith('_age');
          const lo = typeof minVal === 'number' ? minVal + (c.min?.inclusive ? 0 : 1) : (typeof maxVal === 'number' ? maxVal - (isAgeCol ? 40 : 100) : 1);
          const hi = typeof maxVal === 'number' ? maxVal - (c.max?.inclusive ? 0 : 1) : (isAgeCol ? Math.max(lo + 10, 78) : lo + 500);
          const span = Math.max(1, hi - lo);
          const val = lo + ((rowIndex * (isAgeCol ? 11 : 37)) % Math.max(1, Math.floor(span))) + (col.logicalType === 'NUMERIC' ? 0.5 : 0);
          row[col.name] = col.logicalType === 'INTEGER' ? Math.round(Math.min(hi, Math.max(lo, val))) : Number(Math.min(hi, Math.max(lo, val)).toFixed(2));
        } else if (typeof minVal === 'string' || typeof maxVal === 'string') {
          // ISO Date bounds (e.g. order_date >= '2026-01-01')
          const loMs = typeof minVal === 'string' ? Date.parse(minVal) : Date.now() - 180 * 86400000;
          const hiMs = typeof maxVal === 'string' ? Date.parse(maxVal) : loMs + 90 * 86400000;
          if (Number.isFinite(loMs) && Number.isFinite(hiMs)) {
            const safeLo = c.min?.inclusive === false ? loMs + 86400000 : loMs;
            const safeHi = Math.max(safeLo, c.max?.inclusive === false ? hiMs - 86400000 : hiMs);
            const pickMs = safeLo + ((rowIndex * 86400000) % Math.max(86400000, safeHi - safeLo + 86400000));
            const iso = new Date(Math.min(safeHi, Math.max(safeLo, pickMs))).toISOString();
            row[col.name] = col.logicalType === 'TIMESTAMP' ? iso.replace('T', ' ').substring(0, 19) : iso.split('T')[0];
          }
        }
      }
    }

    // Enforce negative exclusions (!= / <> / NOT IN) across all rows
    if (excluded.length > 0 && row[col.name] !== null && row[col.name] !== undefined) {
      const curStr = String(row[col.name]).toLowerCase();
      if (excluded.some((e) => String(e).toLowerCase() === curStr)) {
        row[col.name] = pickExclusionSafeFallback(col, rowIndex, excluded);
      }
    }
  }
}

// ── Master Dataset Generator ──────────────────────────────────────────────────

export function generateSyntheticDataset(
  schemas: Map<string, TableSchema>,
  plan:    TableGenerationPlan,
  options: GeneratorOptions = {},
): GeneratedDataset {
  const rawRows = options.rowsPerTable ?? 20;
  const rowsPerTable = Math.min(1000, Math.max(1, Math.floor(Number.isFinite(rawRows) ? rawRows : 20)));
  const seedOffset   = options.seedOffset ?? 42;
  const groupByCols = options.predicates?.groupByCols || [];
  const havingMin = Math.max(3, options.predicates?.havingMinCount || 3);
  const groupBucketCount = Math.max(2, Math.min(6, Math.floor(rowsPerTable / havingMin)));

  const dataset: GeneratedDataset = new Map();
  // Stores generated row objects for parent tables so child tables can sample keys/tuples
  const generatedRowsStore = new Map<string, Record<string, any>[]>();

  // Generate tables in strictly topological order
  for (const tableName of plan.generationOrder) {
    const schema = schemas.get(tableName);
    if (!schema) continue;

    // Seed faker deterministically per table
    const tableSeed = stringToSeed(tableName, seedOffset);
    faker.seed(tableSeed);

    const tblLower = tableName.toLowerCase();
    const columns = (schema?.columns || []).map(c => c.name);
    const rows: Record<string, any>[] = [];

    // Pre-seed clustered value pools for GROUP BY columns so HAVING COUNT >= K always succeeds
    const groupValuePools = new Map<string, any[]>();
    if (groupByCols.length > 0) {
      for (const col of schema.columns) {
        const colLower = col.name.toLowerCase();
        if (colLower === 'id' || colLower.endsWith('_pk')) continue;
        if (groupByCols.includes(colLower) || groupByCols.includes(`${tblLower}.${colLower}`)) {
          const pool: any[] = [];
          for (let b = 0; b < groupBucketCount; b++) {
            pool.push(generateScalarValue(col, tableName, b));
          }
          groupValuePools.set(col.name, pool);
        }
      }
    }

    // Find incoming relationships where this table is the CHILD
    const incomingRels = plan.relationships.filter(
      r => r.childTable === tableName && generatedRowsStore.has(r.parentTable)
    );

    // Find self-joins on this table
    const selfRel = plan.selfJoins.find(r => r.childTable === tableName);

    for (let rIdx = 0; rIdx < rowsPerTable; rIdx++) {
      const row: Record<string, any> = {};

      // 1. Generate baseline values for each column (clustered for GROUP BY columns)
      for (const col of schema.columns) {
        const gPool = groupValuePools.get(col.name);
        row[col.name] = gPool ? gPool[rIdx % gPool.length] : generateScalarValue(col, tableName, rIdx);
      }

      // 2. Apply Foreign Key Referential Integrity from Parent Tables
      for (const rel of incomingRels) {
        const parentRows = generatedRowsStore.get(rel.parentTable)!;
        if (!parentRows || parentRows.length === 0) continue;

        // Skip self-referencing joins if childTable === parentTable
        if (rel.parentTable === tableName) continue;

        // Determine match vs orphan status based on join type (keep rows 0..1 non-orphan for Golden Cohort)
        let isOrphan = false;
        if (rel.joinType === 'LEFT' || rel.joinType === 'FULL') {
          isOrphan = rIdx >= 2 && (rIdx % 5 === 4);
        }

        // Skew FK cardinality when GROUP BY / HAVING COUNT is active so joined groups stay populated
        const fkSpan = groupByCols.length > 0
          ? Math.min(parentRows.length, groupBucketCount)
          : parentRows.length;

        for (let k = 0; k < rel.childColumns.length; k++) {
          const childCol  = rel.childColumns[k];
          const parentCol = rel.parentColumns[k];
          const fkConstraint = childCol
            ? options.predicates?.constraints?.[`${tblLower}.${childCol.toLowerCase()}`] ||
              options.predicates?.constraints?.[childCol.toLowerCase()]
            : undefined;

          // Protect table's primary key ('id') from being overwritten by FK sampling or nulls
          if (childCol && parentCol && childCol.toLowerCase() !== 'id' && !childCol.toLowerCase().endsWith('_pk')) {
            if (isOrphan && !fkConstraint?.isNotNull) {
              row[childCol] = null;
            } else {
              const parentRowIndex = rIdx % fkSpan;
              const parentRow = parentRows[parentRowIndex];
              if (parentRow && parentRow[parentCol] !== undefined) {
                row[childCol] = parentRow[parentCol];
              }
            }
          }
        }
      }

      // 3. Apply Self-Join Hierarchy (e.g. manager_id -> id)
      if (selfRel) {
        const childCol  = selfRel.childColumns[0];
        const parentCol = selfRel.parentColumns[0];

        // Root manager / CEO: row 0 has NULL manager
        if (rIdx === 0) {
          row[childCol] = null;
        } else {
          // Other employees reference an earlier employee deterministically via seeded PRNG
          const parentIndex = faker.number.int({ min: 0, max: rIdx - 1 });
          row[childCol] = rows[parentIndex]?.[parentCol] ?? 1;
        }
      }

      // 4. Apply Intra-Row Statistical & Logical Correlation (Layer 4)
      correlateRow(row, tableName);

      // 5. Enforce WHERE / HAVING / JOIN predicate constraints (>= 55% matching guarantee)
      enforcePredicateConstraintsOnRow(row, tableName, schema, options.predicates, rIdx, rowsPerTable);

      rows.push(row);
    }

    generatedRowsStore.set(tableName, rows);

    const createSql = generateCreateTableSql(tableName, schema.columns);
    dataset.set(tableName, {
      tableName,
      schema,
      columns,
      rows,
      createSql,
      insertSql: [],
    });
  }

  // Layer 5: Cross-table temporal, refund, and order-item financial rollups
  reconcileCrossTableInvariants(generatedRowsStore, plan.relationships);

  // Emit batched INSERT SQL after cross-table reconciliation completes
  for (const [, entry] of dataset) {
    entry.insertSql = generateInsertSql(entry.tableName, entry.columns, entry.rows);
  }

  return dataset;
}
