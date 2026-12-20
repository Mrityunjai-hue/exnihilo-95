/**
 * worldPackPlus.ts — Lazy-loaded Expanded Data Worlds Marketplace Add-On
 * Space Station, Fantasy RPG, E-Commerce & University relational datasets.
 */

import type { StarterWorld } from '../../data/starterWorlds';

export const EXPANDED_WORLDS: Array<Omit<StarterWorld, 'id'> & { id: string }> = [
  {
    id: 'space-station',
    label: 'Orbital Space Station',
    summary: 'Crew members, station modules, and telemetry alerts.',
    tables: [
      {
        tableName: 'crew_members',
        columns: [
          { name: 'id', sqliteType: 'INTEGER' },
          { name: 'callsign', sqliteType: 'TEXT' },
          { name: 'role', sqliteType: 'TEXT' },
          { name: 'mission_days', sqliteType: 'INTEGER' },
        ],
        rows: [
          [1, 'Vega-1', 'Commander', 148],
          [2, 'Kite-4', 'Flight Engineer', 92],
          [3, 'Orion-2', 'Biologist', 148],
          [4, 'Pulse-7', 'Medical Officer', 61],
        ],
      },
      {
        tableName: 'station_logs',
        columns: [
          { name: 'id', sqliteType: 'INTEGER' },
          { name: 'crew_id', sqliteType: 'INTEGER' },
          { name: 'module', sqliteType: 'TEXT' },
          { name: 'severity', sqliteType: 'TEXT' },
          { name: 'oxygen_pct', sqliteType: 'REAL' },
        ],
        rows: [
          [1, 1, 'Command Deck', 'NOMINAL', 99.2],
          [2, 2, 'Solar Truss', 'WARNING', 97.6],
          [3, 3, 'Hydroponics', 'NOMINAL', 99.8],
          [4, 2, 'Airlock B', 'CRITICAL', 94.1],
          [5, 4, 'Med Bay', 'NOMINAL', 99.5],
        ],
      },
    ],
    sampleQuery: `SELECT c.callsign, c.role, l.module, l.severity, l.oxygen_pct\nFROM station_logs l\nJOIN crew_members c ON c.id = l.crew_id\nORDER BY l.oxygen_pct ASC;`,
  },
  {
    id: 'fantasy-rpg',
    label: 'Fantasy RPG Guild',
    summary: 'Adventurers, quests, and gold rewards.',
    tables: [
      {
        tableName: 'heroes',
        columns: [
          { name: 'id', sqliteType: 'INTEGER' },
          { name: 'name', sqliteType: 'TEXT' },
          { name: 'class', sqliteType: 'TEXT' },
          { name: 'level', sqliteType: 'INTEGER' },
        ],
        rows: [
          [1, 'Lyra Ashford', 'Ranger', 14],
          [2, 'Thorin Vance', 'Paladin', 18],
          [3, 'Sera Nyx', 'Mage', 16],
          [4, 'Bram Ironfoot', 'Rogue', 12],
        ],
      },
      {
        tableName: 'quests',
        columns: [
          { name: 'id', sqliteType: 'INTEGER' },
          { name: 'hero_id', sqliteType: 'INTEGER' },
          { name: 'title', sqliteType: 'TEXT' },
          { name: 'reward_gold', sqliteType: 'INTEGER' },
          { name: 'completed', sqliteType: 'INTEGER' },
        ],
        rows: [
          [1, 2, 'Siege of Amber Keep', 1400, 1],
          [2, 3, 'Astral Spire Cipher', 980, 1],
          [3, 1, 'Whispering Pine Hunt', 620, 1],
          [4, 4, 'Crown Vault Heist', 2100, 0],
          [5, 2, 'Wyrmgate Escort', 850, 1],
        ],
      },
    ],
    sampleQuery: `SELECT h.name, h.class, COUNT(q.id) AS quests, SUM(q.reward_gold) AS gold\nFROM heroes h\nJOIN quests q ON h.id = q.hero_id\nWHERE q.completed = 1\nGROUP BY h.id, h.name, h.class\nORDER BY gold DESC;`,
  },
  {
    id: 'ecommerce-pro',
    label: 'Modern E-Commerce',
    summary: 'Products, orders, and customer cohorts.',
    tables: [
      {
        tableName: 'store_products',
        columns: [
          { name: 'id', sqliteType: 'INTEGER' },
          { name: 'sku', sqliteType: 'TEXT' },
          { name: 'category', sqliteType: 'TEXT' },
          { name: 'price_usd', sqliteType: 'REAL' },
        ],
        rows: [
          [1, 'KEY-65', 'Peripherals', 149.0],
          [2, 'MON-27', 'Displays', 389.0],
          [3, 'MIC-USB', 'Audio', 119.0],
          [4, 'LAMP-01', 'Desk', 74.5],
        ],
      },
      {
        tableName: 'store_sales',
        columns: [
          { name: 'id', sqliteType: 'INTEGER' },
          { name: 'product_id', sqliteType: 'INTEGER' },
          { name: 'region', sqliteType: 'TEXT' },
          { name: 'units', sqliteType: 'INTEGER' },
          { name: 'total_usd', sqliteType: 'REAL' },
        ],
        rows: [
          [1, 1, 'North America', 14, 2086.0],
          [2, 2, 'Europe', 9, 3501.0],
          [3, 3, 'APAC', 22, 2618.0],
          [4, 4, 'North America', 30, 2235.0],
          [5, 2, 'North America', 12, 4668.0],
        ],
      },
    ],
    sampleQuery: `SELECT p.category, s.region, SUM(s.units) AS units, ROUND(SUM(s.total_usd), 2) AS revenue\nFROM store_sales s\nJOIN store_products p ON p.id = s.product_id\nGROUP BY p.category, s.region\nORDER BY revenue DESC;`,
  },
  {
    id: 'university',
    label: 'University Enrollment',
    summary: 'Students, courses, and grade performance.',
    tables: [
      {
        tableName: 'courses',
        columns: [
          { name: 'id', sqliteType: 'INTEGER' },
          { name: 'code', sqliteType: 'TEXT' },
          { name: 'department', sqliteType: 'TEXT' },
          { name: 'credits', sqliteType: 'INTEGER' },
        ],
        rows: [
          [1, 'CS-301', 'Computer Science', 4],
          [2, 'MATH-204', 'Mathematics', 3],
          [3, 'DS-410', 'Data Science', 4],
          [4, 'ECON-115', 'Economics', 3],
        ],
      },
      {
        tableName: 'enrollments',
        columns: [
          { name: 'id', sqliteType: 'INTEGER' },
          { name: 'course_id', sqliteType: 'INTEGER' },
          { name: 'student_name', sqliteType: 'TEXT' },
          { name: 'score', sqliteType: 'REAL' },
        ],
        rows: [
          [1, 1, 'Aarav Mehta', 94.5],
          [2, 1, 'Maya Lin', 88.0],
          [3, 2, 'Lucas Park', 81.5],
          [4, 3, 'Sofia Rossi', 96.0],
          [5, 3, 'Aarav Mehta', 91.0],
          [6, 4, 'Noah Bennett', 85.0],
        ],
      },
    ],
    sampleQuery: `SELECT c.code, c.department, COUNT(*) AS students, ROUND(AVG(e.score), 1) AS avg_score\nFROM courses c\nJOIN enrollments e ON e.course_id = c.id\nGROUP BY c.code, c.department\nORDER BY avg_score DESC;`,
  },
];
