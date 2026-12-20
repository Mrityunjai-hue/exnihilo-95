/**
 * snippetsPackPro.ts — Lazy-loaded SQL Power Snippets Marketplace Add-On
 */

import type { Dialect } from '../../engine/parser';

export interface ProSnippetItem {
  id: string;
  name: string;
  dialect: Dialect;
  tag: string;
  sql: string;
}

export const PRO_SNIPPETS: ProSnippetItem[] = [
  {
    id: 'pro_running_total',
    name: 'Running Revenue Total',
    dialect: 'PostgreSQL',
    tag: 'Window',
    sql: `SELECT order_date, total_amount,\n  SUM(total_amount) OVER (ORDER BY order_date) AS running_total\nFROM orders\nORDER BY order_date;`,
  },
  {
    id: 'pro_mom_growth',
    name: 'Period-over-Period Delta (LAG)',
    dialect: 'PostgreSQL',
    tag: 'Analytics',
    sql: `SELECT order_date, total_amount,\n  total_amount - LAG(total_amount) OVER (ORDER BY order_date) AS delta\nFROM orders\nORDER BY order_date;`,
  },
  {
    id: 'pro_top_n_group',
    name: 'Top 2 Orders Per Customer',
    dialect: 'PostgreSQL',
    tag: 'Ranking',
    sql: `WITH ranked AS (\n  SELECT customer_id, id, total_amount,\n    ROW_NUMBER() OVER (PARTITION BY customer_id ORDER BY total_amount DESC) AS rn\n  FROM orders\n)\nSELECT * FROM ranked WHERE rn <= 2;`,
  },
  {
    id: 'pro_duplicates',
    name: 'Find Duplicate Emails',
    dialect: 'SQLite',
    tag: 'Data QA',
    sql: `SELECT email, COUNT(*) AS occurrences\nFROM customers\nGROUP BY email\nHAVING COUNT(*) > 1\nORDER BY occurrences DESC;`,
  },
  {
    id: 'pro_null_audit',
    name: 'NULL Completeness Audit',
    dialect: 'SQLite',
    tag: 'Data QA',
    sql: `SELECT COUNT(*) AS total_rows,\n  SUM(CASE WHEN email IS NULL THEN 1 ELSE 0 END) AS missing_emails,\n  ROUND(100.0 * COUNT(email) / NULLIF(COUNT(*), 0), 1) AS fill_rate_pct\nFROM customers;`,
  },
  {
    id: 'pro_pareto',
    name: 'Pareto 80/20 Share of Revenue',
    dialect: 'PostgreSQL',
    tag: 'Analytics',
    sql: `SELECT customer_id, SUM(total_amount) AS spend,\n  ROUND(100.0 * SUM(total_amount) / SUM(SUM(total_amount)) OVER (), 2) AS share_pct\nFROM orders\nGROUP BY customer_id\nORDER BY spend DESC;`,
  },
  {
    id: 'pro_anti_join',
    name: 'Inactive Customers (Anti-Join)',
    dialect: 'SQLite',
    tag: 'Joins',
    sql: `SELECT c.id, c.name\nFROM customers c\nLEFT JOIN orders o ON c.id = o.customer_id\nWHERE o.id IS NULL;`,
  },
  {
    id: 'pro_bucket_hist',
    name: 'Order Value Histogram Buckets',
    dialect: 'SQLite',
    tag: 'Distribution',
    sql: `SELECT\n  CASE\n    WHEN total_amount < 50 THEN '01: < $50'\n    WHEN total_amount < 150 THEN '02: $50-$149'\n    WHEN total_amount < 300 THEN '03: $150-$299'\n    ELSE '04: $300+'\n  END AS bucket,\n  COUNT(*) AS orders\nFROM orders\nGROUP BY bucket\nORDER BY bucket;`,
  },
];
