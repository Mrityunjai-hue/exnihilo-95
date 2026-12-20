/**
 * token_dictionary.ts — Impenetrable Word-Boundary Column Tokenizer & Type Dispatcher
 *
 * Replaces loose string matching with strict O(1) set lookups, tokenized word-boundary (\b) regexes,
 * and exact prefix/suffix rules to eliminate substring collisions (e.g. country vs count, discount vs count, manager vs age).
 */

import { fakerEN as faker } from '@faker-js/faker';
import { LogicalType } from './inference';
import { decomposeColumnStem } from './stem_decomposer';

// ── Exact Canonical Column Map (O(1) Lookup) ─────────────────────────────────
const EXACT_VARCHAR_COLS = new Set([
  'country', 'city', 'state', 'province', 'address', 'street', 'zip', 'postal',
  'phone', 'mobile', 'email', 'name', 'first_name', 'last_name', 'firstname', 'lastname',
  'title', 'job_title', 'description', 'notes', 'comment', 'body', 'sku', 'status',
  'type', 'category', 'role', 'company', 'organization', 'department', 'domain', 'url',
  'website', 'ip_address', 'ip', 'uuid', 'guid', 'stage', 'deal_stage', 'message',
  'chat_message', 'manager', 'manager_name', 'account_code', 'account_name', 'blood_type',
  'doctor_name', 'patient_name', 'event_type', 'currency', 'plan_tier',
  // Books & Publishing attributes
  'author', 'author_name', 'writer', 'book_title', 'cover_type', 'cover', 'binding',
  'translated', 'transcript', 'publisher', 'isbn', 'genre', 'edition'
]);

const EXACT_NUMERIC_COLS = new Set([
  'price', 'unit_price', 'amount', 'total_amount', 'total', 'cost', 'unit_cost',
  'score', 'rating', 'balance', 'salary', 'weight', 'height', 'discount',
  'discount_rate', 'tax', 'subtotal', 'total_price'
]);

const EXACT_INTEGER_COLS = new Set([
  'id', 'user_id', 'order_id', 'customer_id', 'product_id', 'employee_id', 'book_id',
  'age', 'qty', 'quantity', 'count', 'item_count', 'total_pages', 'page_count', 'stock_quantity',
  'stock', 'year', 'year_born', 'dob_year', 'pages', 'num_pages', 'publication_year'
]);

const EXACT_DATE_COLS = new Set([
  'date', 'created_at', 'updated_at', 'deleted_at', 'hire_date', 'dob', 'birth_date',
  'timestamp', 'sale_date', 'event_time', 'start_date', 'end_date', 'published_date'
]);

const EXACT_BOOLEAN_COLS = new Set([
  'is_active', 'is_verified', 'is_admin', 'has_discount', 'can_edit', 'was_deleted', 'active',
  'is_translated', 'has_transcript'
]);

// ── Impenetrable Token Matcher ───────────────────────────────────────────────

export interface ColumnMatchResult {
  logicalType: LogicalType;
  fakerGenerator?: () => any;
  source: string;
}

export function matchColumnToken(colName: string): ColumnMatchResult | null {
  const n = colName.toLowerCase().trim();

  // Tier 1: Primary Key / Foreign Key integer rules
  if (n === 'id' || n.endsWith('_id') || n.endsWith('_pk') || n.endsWith('_fk')) {
    return {
      logicalType: 'INTEGER',
      source: `token dictionary: exact PK/FK pattern '${colName}' → INTEGER`
    };
  }

  // Tier 2: Exact Set Lookups (O(1)) — leave table-sensitive names ('name', 'sku', etc.) able to use table context when undefined
  if (EXACT_VARCHAR_COLS.has(n)) {
    const gen = getFakerGeneratorForToken(n);
    return {
      logicalType: 'VARCHAR',
      ...(gen ? { fakerGenerator: gen } : {}),
      source: `token dictionary: exact match '${n}' → VARCHAR`
    };
  }
  if (EXACT_NUMERIC_COLS.has(n)) {
    const gen = getFakerGeneratorForToken(n);
    return {
      logicalType: 'NUMERIC',
      ...(gen ? { fakerGenerator: gen } : {}),
      source: `token dictionary: exact match '${n}' → NUMERIC`
    };
  }
  if (EXACT_INTEGER_COLS.has(n)) {
    const gen = getFakerGeneratorForToken(n);
    return {
      logicalType: 'INTEGER',
      ...(gen ? { fakerGenerator: gen } : {}),
      source: `token dictionary: exact match '${n}' → INTEGER`
    };
  }
  if (EXACT_DATE_COLS.has(n)) {
    const gen = getFakerGeneratorForToken(n);
    return {
      logicalType: 'DATE',
      ...(gen ? { fakerGenerator: gen } : {}),
      source: `token dictionary: exact match '${n}' → DATE`
    };
  }
  if (EXACT_BOOLEAN_COLS.has(n)) {
    const gen = getFakerGeneratorForToken(n);
    return {
      logicalType: 'BOOLEAN',
      ...(gen ? { fakerGenerator: gen } : {}),
      source: `token dictionary: exact match '${n}' → BOOLEAN`
    };
  }

  // Tier 2.5: Physical, Biological & Sensor Stem Decomposer (v3.0)
  const stemMatch = decomposeColumnStem(colName);
  if (stemMatch) {
    return {
      logicalType: stemMatch.logicalType,
      fakerGenerator: () => stemMatch.generate(0),
      source: `stem decomposer: calibrated ${stemMatch.semanticCategory} → ${stemMatch.logicalType}`
    };
  }

  // Tier 3: Strict Suffix Rules & Engineering/Time Unit Suffixes
  if (
    n.endsWith('_country') || n.endsWith('_city') || n.endsWith('_state') || n.endsWith('_name') ||
    n.endsWith('_email') || n.endsWith('_phone') || n.endsWith('_code') || n.endsWith('_author') ||
    n.endsWith('_title') || n.endsWith('_zone') || n.endsWith('_status') || n.endsWith('_tier') ||
    n.endsWith('_style') || n.endsWith('_season') || n.endsWith('_symbol')
  ) {
    const gen = getFakerGeneratorForToken(n);
    return { logicalType: 'VARCHAR', ...(gen ? { fakerGenerator: gen } : {}), source: `token dictionary: suffix rule → VARCHAR` };
  }
  if (
    n.endsWith('_price') || n.endsWith('_amount') || n.endsWith('_cost') || n.endsWith('_score') ||
    n.endsWith('_rate') || n.endsWith('_balance') || n.endsWith('_salary') || n.endsWith('_nm') ||
    n.endsWith('_ms') || n.endsWith('_km') || n.endsWith('_m') || n.endsWith('_kg') ||
    n.endsWith('_mw') || n.endsWith('_pct') || n.endsWith('_db') || n.endsWith('_tbps') ||
    n.endsWith('_hz') || n.endsWith('_usd') || n.endsWith('_eur') || n.endsWith('_ratio') ||
    n.endsWith('_gpa')
  ) {
    const gen = getFakerGeneratorForToken(n);
    return { logicalType: 'NUMERIC', ...(gen ? { fakerGenerator: gen } : {}), source: `token dictionary: numeric/unit suffix rule → NUMERIC` };
  }
  if (
    n.endsWith('_count') || n.endsWith('_qty') || n.endsWith('_pages') || n.endsWith('_num') ||
    n.endsWith('_year') || n.endsWith('_seconds') || n.endsWith('_secs') || n.endsWith('_mins') ||
    n.endsWith('_minutes') || n.endsWith('_hours') || n.endsWith('_days') || n.endsWith('_years') ||
    n.endsWith('_sqft') || n.endsWith('_bpm') || n.endsWith('_kcal') || n.endsWith('_left')
  ) {
    const gen = getFakerGeneratorForToken(n);
    return { logicalType: 'INTEGER', ...(gen ? { fakerGenerator: gen } : {}), source: `token dictionary: integer/duration suffix rule → INTEGER` };
  }
  if (n.endsWith('_at') || n.endsWith('_date') || n.endsWith('_time')) {
    return { logicalType: 'TIMESTAMP', fakerGenerator: getFakerGeneratorForToken(n), source: `token dictionary: suffix rule → TIMESTAMP` };
  }

  // Tier 4: Strict Prefix Rules
  if (n.startsWith('is_') || n.startsWith('has_') || n.startsWith('can_') || n.startsWith('was_')) {
    return { logicalType: 'BOOLEAN', fakerGenerator: getFakerGeneratorForToken(n), source: `token dictionary: prefix rule → BOOLEAN` };
  }
  if (n.startsWith('num_') || n.startsWith('count_') || n.startsWith('cnt_') || n.startsWith('sum_') || n.startsWith('avg_')) {
    return { logicalType: 'INTEGER', fakerGenerator: getFakerGeneratorForToken(n), source: `token dictionary: prefix rule → INTEGER` };
  }

  // Tier 5: Word Boundary Token Regexes & Specific Patterns (Strict matching to prevent transcript matching ip!)
  if (n === 'ip' || n.includes('ip_address') || n.endsWith('_ip') || n.startsWith('ip_') || n.includes('_ip_') || n === 'ipv4' || n === 'ipv6') {
    return { logicalType: 'VARCHAR', fakerGenerator: () => faker.internet.ipv4(), source: `token dictionary: ip address pattern → VARCHAR` };
  }
  if (n === 'url' || n.includes('website') || n.endsWith('_url') || n.startsWith('url_') || n.includes('_url_')) {
    return { logicalType: 'VARCHAR', fakerGenerator: () => faker.internet.url(), source: `token dictionary: url pattern → VARCHAR` };
  }
  if (n === 'uuid' || n === 'guid' || n.endsWith('_uuid') || n.endsWith('_guid')) {
    return { logicalType: 'VARCHAR', fakerGenerator: () => faker.string.uuid(), source: `token dictionary: uuid pattern → VARCHAR` };
  }
  if (/\b(author|writer)\b/.test(n)) {
    return { logicalType: 'VARCHAR', fakerGenerator: getFakerGeneratorForToken('author'), source: `token dictionary: word boundary → author VARCHAR` };
  }
  if (/\b(title|book_title)\b/.test(n)) {
    return { logicalType: 'VARCHAR', fakerGenerator: getFakerGeneratorForToken('title'), source: `token dictionary: word boundary → title VARCHAR` };
  }
  if (/\b(cover|cover_type|binding)\b/.test(n)) {
    return { logicalType: 'VARCHAR', fakerGenerator: getFakerGeneratorForToken('cover_type'), source: `token dictionary: word boundary → cover_type VARCHAR` };
  }
  if (/\b(transcript)\b/.test(n)) {
    return { logicalType: 'VARCHAR', fakerGenerator: getFakerGeneratorForToken('transcript'), source: `token dictionary: word boundary → transcript VARCHAR` };
  }
  if (/\b(translated)\b/.test(n)) {
    return { logicalType: 'VARCHAR', fakerGenerator: getFakerGeneratorForToken('translated'), source: `token dictionary: word boundary → translated VARCHAR` };
  }
  if (/\b(country|nation|territory)\b/.test(n)) {
    return { logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['India', 'United States', 'United Kingdom', 'Canada', 'Germany', 'Australia', 'Japan', 'France']), source: `token dictionary: word boundary → country VARCHAR` };
  }
  if (/\b(city|town|municipality)\b/.test(n)) {
    return { logicalType: 'VARCHAR', fakerGenerator: () => faker.location.city(), source: `token dictionary: word boundary → city VARCHAR` };
  }
  if (/\b(stage|phase|step)\b/.test(n)) {
    return { logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Prospect', 'Qualified', 'Proposal', 'Negotiation', 'Closed Won', 'Closed Lost']), source: `token dictionary: word boundary → stage VARCHAR` };
  }
  if (/\b(discount|markup|rebate)\b/.test(n)) {
    return { logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: 0.05, max: 0.50, fractionDigits: 2 }).toFixed(2)), source: `token dictionary: word boundary → discount NUMERIC` };
  }
  if (/\b(age)\b/.test(n)) {
    return { logicalType: 'INTEGER', fakerGenerator: () => faker.number.int({ min: 18, max: 75 }), source: `token dictionary: word boundary → age INTEGER` };
  }
  if (/\b(count|qty|quantity|pages)\b/.test(n)) {
    return { logicalType: 'INTEGER', fakerGenerator: () => faker.number.int({ min: 1, max: 50 }), source: `token dictionary: word boundary → count INTEGER` };
  }

  return null;
}

export function getFakerGeneratorForToken(colName: string): (() => any) | undefined {
  const n = colName.toLowerCase().trim();

  // Check stem decomposer first for calibrated domain values
  const stem = decomposeColumnStem(colName);
  if (stem) return () => stem.generate(0);

  // Books & Literature Generators
  if (n === 'author' || n.includes('author') || n === 'writer') {
    return () => faker.helpers.arrayElement([
      'J.K. Rowling', 'George R.R. Martin', 'Stephen King', 'Agatha Christie',
      'Ernest Hemingway', 'Mark Twain', 'Charles Dickens', 'Leo Tolstoy',
      'Jane Austen', 'F. Scott Fitzgerald', 'J.R.R. Tolkien', 'Arthur Conan Doyle'
    ]);
  }
  if (n === 'title' || n.includes('book_title') || n === 'book_name') {
    return () => faker.helpers.arrayElement([
      'The Silent Patient', 'To Kill a Mockingbird', '1984', 'The Great Gatsby',
      'Pride and Prejudice', 'The Hobbit', 'Fahrenheit 451', 'Brave New World',
      'The Catcher in the Rye', 'Crime and Punishment', 'The Alchemist', 'Dune'
    ]);
  }
  if (n === 'cover' || n === 'cover_type' || n === 'binding') {
    return () => faker.helpers.arrayElement(['Hardcover', 'Paperback', 'Audiobook', 'E-Book']);
  }
  if (n === 'transcript' || n === 'has_transcript') {
    return () => faker.helpers.arrayElement(['Available', 'Pending', 'In Review', 'Completed', 'Not Required']);
  }
  if (n === 'translated' || n === 'is_translated') {
    return () => faker.helpers.arrayElement(['English', 'Spanish', 'French', 'German', 'Japanese', 'Original']);
  }
  if (n === 'pages' || n.includes('pages') || n.includes('page_count')) {
    return () => faker.number.int({ min: 140, max: 880 });
  }

  if (n.includes('country')) return () => faker.helpers.arrayElement(['India', 'United States', 'United Kingdom', 'Canada', 'Germany', 'Australia', 'Japan', 'France']);
  if (n.includes('city')) return () => faker.location.city();
  if (n.includes('state') || n.includes('province')) return () => faker.location.state();
  if (n.includes('email')) return () => faker.internet.email().toLowerCase();
  if (n.includes('phone') || n.includes('mobile')) return () => faker.phone.number();
  if (n === 'url' || n.includes('website') || n.endsWith('_url') || n.startsWith('url_') || n.includes('_url_')) return () => faker.internet.url();
  if (n === 'ip' || n.includes('ip_address') || n.endsWith('_ip') || n.startsWith('ip_') || n.includes('_ip_')) return () => faker.internet.ipv4();
  if (n === 'uuid' || n === 'guid' || n.endsWith('_uuid') || n.endsWith('_guid')) return () => faker.string.uuid();
  if (n === 'sku' || n.endsWith('_code') || n === 'account_code') {
    const prefix = n.replace(/_code$/, '').slice(0, 3).toUpperCase() || 'REC';
    return () => `${prefix}-${faker.string.alphanumeric(6).toUpperCase()}`;
  }
  if (n === 'status' || n.endsWith('_status')) return () => faker.helpers.arrayElement(['active', 'pending', 'completed', 'verified', 'archived']);
  if (n === 'category' || n === 'type') return () => faker.helpers.arrayElement(['Core', 'Standard', 'Premium', 'Specialty', 'Enterprise']);
  if (n === 'role') return () => faker.helpers.arrayElement(['admin', 'member', 'manager', 'editor', 'viewer']);
  if (n === 'genre') return () => faker.helpers.arrayElement(['Drama', 'Documentary', 'Sci-Fi', 'Thriller', 'Indie Feature', 'Animation']);
  if (n === 'edition') return () => faker.helpers.arrayElement(['First Edition', 'Collector Reprint', 'Revised Edition', 'Digital Release']);
  if (n === 'publisher') return () => faker.company.name();
  if (n === 'isbn') return () => `978-${faker.string.numeric(1)}-${faker.string.numeric(4)}-${faker.string.numeric(4)}-${faker.string.numeric(1)}`;
  if (n === 'company' || n === 'organization') return () => faker.company.name();
  if (n === 'department') return () => faker.helpers.arrayElement(['Engineering', 'Marketing', 'Sales', 'Operations', 'Finance', 'Research']);
  if (n === 'currency') return () => faker.helpers.arrayElement(['USD', 'EUR', 'GBP', 'JPY']);
  if (n === 'plan_tier' || n.endsWith('_tier')) return () => faker.helpers.arrayElement(['Starter', 'Growth', 'Business', 'Enterprise']);
  if (n === 'blood_type') return () => faker.helpers.arrayElement(['O+', 'A+', 'B+', 'AB+', 'O-', 'A-']);
  if (n === 'address' || n === 'street') return () => faker.location.streetAddress();
  if (n === 'zip' || n === 'postal') return () => faker.location.zipCode();
  if (n === 'first_name' || n === 'firstname') return () => faker.person.firstName();
  if (n === 'last_name' || n === 'lastname') return () => faker.person.lastName();
  if (n === 'full_name' || n === 'customer_name' || n === 'user_name' || n === 'employee_name' || n === 'doctor_name' || n === 'patient_name' || n === 'manager_name' || n === 'pilot_name' || n === 'driver_name' || n === 'student_name') {
    return () => `${faker.person.firstName()} ${faker.person.lastName()}`;
  }
  if (n === 'name' || n.endsWith('_name') || n === 'description' || n === 'notes' || n === 'comment' || n === 'body' || n === 'message' || n === 'chat_message' || n.endsWith('_style') || n.endsWith('_season') || n.endsWith('_symbol') || n.endsWith('_zone') || n.endsWith('_nm') || n.endsWith('_seconds') || n.endsWith('_mins') || n.endsWith('_hours')) {
    return undefined; // Defer to table-context-aware generator in generator.ts / column_intelligence.ts
  }
  if (n.includes('discount')) return () => parseFloat(faker.number.float({ min: 0.05, max: 0.50, fractionDigits: 2 }).toFixed(2));
  if (n.includes('price') || n.includes('amount') || n.includes('cost') || n === 'total') return () => parseFloat(faker.commerce.price({ min: 10, max: 1000, dec: 2 }));
  if (n.includes('salary')) return () => faker.number.int({ min: 45000, max: 185000 });
  if (n === 'age' || n.endsWith('_age')) return () => faker.number.int({ min: 18, max: 75 });
  if (n === 'count' || n.endsWith('_count') || n.startsWith('count_') || n.includes('qty') || n.includes('quantity')) return () => faker.number.int({ min: 1, max: 50 });
  if (n.includes('score') || n.includes('rating')) return () => parseFloat(faker.number.float({ min: 1.0, max: 5.0, fractionDigits: 1 }).toFixed(1));
  if (n.includes('balance')) return () => parseFloat(faker.commerce.price({ min: 50, max: 25000, dec: 2 }));
  if (n.includes('date') || n.includes('time') || n.includes('_at')) return () => faker.date.recent().toISOString();
  if (n.startsWith('is_') || n.startsWith('has_') || n === 'active') return () => faker.datatype.boolean();

  return undefined;
}
