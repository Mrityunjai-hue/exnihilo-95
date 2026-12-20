/**
 * starterWorlds.ts — 3 Curated 1-Click Relational Starter Worlds (100% Offline)
 * Materializes clean multi-table datasets directly into SQLite WASM so new users
 * can immediately explore JOINs, ERD graphs, charts, and Logical Step-by-Step playback.
 */

export interface StarterWorldTable {
  tableName: string;
  columns: Array<{ name: string; sqliteType: 'INTEGER' | 'REAL' | 'TEXT' }>;
  rows: unknown[][];
}

export interface StarterWorld {
  id: 'hospital' | 'saas' | 'flights';
  label: string;
  summary: string;
  tables: StarterWorldTable[];
  sampleQuery: string;
}

export const STARTER_WORLDS: StarterWorld[] = [
  {
    id: 'hospital',
    label: 'Hospital & Triage',
    summary: 'Doctors, patients, and emergency visits with acuity scores.',
    tables: [
      {
        tableName: 'doctors',
        columns: [
          { name: 'id', sqliteType: 'INTEGER' },
          { name: 'name', sqliteType: 'TEXT' },
          { name: 'specialty', sqliteType: 'TEXT' },
        ],
        rows: [
          [1, 'Dr. Elena Patel', 'Cardiology'],
          [2, 'Dr. Marcus Chen', 'Emergency'],
          [3, 'Dr. Priya Nair', 'Pediatrics'],
          [4, 'Dr. Jonas Berg', 'Neurology'],
        ],
      },
      {
        tableName: 'patients',
        columns: [
          { name: 'id', sqliteType: 'INTEGER' },
          { name: 'full_name', sqliteType: 'TEXT' },
          { name: 'age', sqliteType: 'INTEGER' },
          { name: 'city', sqliteType: 'TEXT' },
        ],
        rows: [
          [1, 'Maya Brooks', 34, 'Chicago'],
          [2, 'Liam Foster', 62, 'Boston'],
          [3, 'Noah Kim', 9, 'Seattle'],
          [4, 'Sara Lopez', 47, 'Austin'],
          [5, 'Omar Farah', 55, 'Denver'],
          [6, 'Chloe Grant', 28, 'Chicago'],
        ],
      },
      {
        tableName: 'visits',
        columns: [
          { name: 'id', sqliteType: 'INTEGER' },
          { name: 'patient_id', sqliteType: 'INTEGER' },
          { name: 'doctor_id', sqliteType: 'INTEGER' },
          { name: 'acuity_level', sqliteType: 'INTEGER' },
          { name: 'bill_usd', sqliteType: 'REAL' },
          { name: 'status', sqliteType: 'TEXT' },
        ],
        rows: [
          [1, 1, 2, 3, 420.0, 'DISCHARGED'],
          [2, 2, 1, 5, 2850.5, 'ADMITTED'],
          [3, 3, 3, 2, 195.0, 'DISCHARGED'],
          [4, 4, 4, 4, 1640.0, 'ADMITTED'],
          [5, 5, 1, 4, 1920.75, 'DISCHARGED'],
          [6, 6, 2, 1, 140.0, 'DISCHARGED'],
          [7, 2, 2, 5, 3100.0, 'ADMITTED'],
          [8, 1, 1, 3, 680.25, 'DISCHARGED'],
        ],
      },
    ],
    sampleQuery: `SELECT d.specialty, COUNT(v.id) AS visit_count, ROUND(SUM(v.bill_usd), 2) AS total_billed
FROM visits v
JOIN doctors d ON v.doctor_id = d.id
WHERE v.acuity_level >= 2
GROUP BY d.specialty
ORDER BY total_billed DESC;`,
  },
  {
    id: 'saas',
    label: 'SaaS Billing & Churn',
    summary: 'Accounts, plans, and monthly invoices for MRR analytics.',
    tables: [
      {
        tableName: 'plans',
        columns: [
          { name: 'id', sqliteType: 'INTEGER' },
          { name: 'plan_name', sqliteType: 'TEXT' },
          { name: 'monthly_usd', sqliteType: 'REAL' },
        ],
        rows: [
          [1, 'Starter', 29],
          [2, 'Growth', 99],
          [3, 'Enterprise', 499],
        ],
      },
      {
        tableName: 'accounts',
        columns: [
          { name: 'id', sqliteType: 'INTEGER' },
          { name: 'company', sqliteType: 'TEXT' },
          { name: 'plan_id', sqliteType: 'INTEGER' },
          { name: 'region', sqliteType: 'TEXT' },
          { name: 'status', sqliteType: 'TEXT' },
        ],
        rows: [
          [1, 'Northwind Labs', 3, 'US', 'ACTIVE'],
          [2, 'Kestrel Cloud', 2, 'EU', 'ACTIVE'],
          [3, 'Pixelcraft IO', 1, 'APAC', 'CHURNED'],
          [4, 'Harbor Systems', 3, 'US', 'ACTIVE'],
          [5, 'Verdant Data', 2, 'EU', 'ACTIVE'],
          [6, 'Brightline Dev', 1, 'US', 'ACTIVE'],
        ],
      },
      {
        tableName: 'invoices',
        columns: [
          { name: 'id', sqliteType: 'INTEGER' },
          { name: 'account_id', sqliteType: 'INTEGER' },
          { name: 'amount_usd', sqliteType: 'REAL' },
          { name: 'paid', sqliteType: 'INTEGER' },
        ],
        rows: [
          [1, 1, 499, 1],
          [2, 2, 99, 1],
          [3, 3, 29, 0],
          [4, 4, 499, 1],
          [5, 5, 99, 1],
          [6, 6, 29, 1],
          [7, 1, 499, 1],
          [8, 4, 499, 1],
        ],
      },
    ],
    sampleQuery: `SELECT p.plan_name, COUNT(DISTINCT a.id) AS active_accounts, ROUND(SUM(i.amount_usd), 2) AS paid_revenue
FROM invoices i
JOIN accounts a ON i.account_id = a.id
JOIN plans p ON a.plan_id = p.id
WHERE i.paid = 1 AND a.status = 'ACTIVE'
GROUP BY p.plan_name
ORDER BY paid_revenue DESC;`,
  },
  {
    id: 'flights',
    label: 'Flight Operations',
    summary: 'Airports, airlines, and scheduled routes with delays.',
    tables: [
      {
        tableName: 'airlines',
        columns: [
          { name: 'id', sqliteType: 'INTEGER' },
          { name: 'carrier', sqliteType: 'TEXT' },
          { name: 'alliance', sqliteType: 'TEXT' },
        ],
        rows: [
          [1, 'Skyline Air', 'Star'],
          [2, 'Atlas Express', 'One'],
          [3, 'Pacific Wing', 'Sky'],
        ],
      },
      {
        tableName: 'flights',
        columns: [
          { name: 'id', sqliteType: 'INTEGER' },
          { name: 'airline_id', sqliteType: 'INTEGER' },
          { name: 'flight_code', sqliteType: 'TEXT' },
          { name: 'route', sqliteType: 'TEXT' },
          { name: 'delay_mins', sqliteType: 'INTEGER' },
          { name: 'passengers', sqliteType: 'INTEGER' },
        ],
        rows: [
          [1, 1, 'SK-104', 'SFO-JFK', 12, 168],
          [2, 1, 'SK-209', 'ORD-LAX', 45, 152],
          [3, 2, 'AT-411', 'LHR-BOS', 0, 210],
          [4, 2, 'AT-518', 'DFW-MIA', 68, 134],
          [5, 3, 'PW-802', 'HND-SEA', 5, 240],
          [6, 3, 'PW-914', 'SIN-SYD', 22, 198],
        ],
      },
    ],
    sampleQuery: `SELECT a.carrier, COUNT(f.id) AS flights, ROUND(AVG(f.delay_mins), 1) AS avg_delay_min, SUM(f.passengers) AS total_pax
FROM flights f
JOIN airlines a ON f.airline_id = a.id
GROUP BY a.carrier
ORDER BY avg_delay_min ASC;`,
  },
];
