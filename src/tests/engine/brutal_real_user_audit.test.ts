import { describe, expect, it } from 'vitest';
import { SQLExecutor } from '../../engine/executor';
import { reconcileCrossTableInvariants, correlateRow } from '../../engine/row_correlator';
import { transpileDialectSugar } from '../../engine/transpiler';
import { generateInsertSql } from '../../engine/generator';

const HONORIFIC_RE = /\b(DVM|DDS|MD|PhD|Jr\.|Sr\.|III|IV|II|V|Dr\.|Mr\.|Mrs\.|Ms\.|Miss)\b/;

const UNTHINKABLE_USER_QUERIES: Array<{ label: string; sql: string; dialect: 'PostgreSQL' | 'MySQL' | 'SQLite' | 'SSMS' }> = [
  // Everyday, hyper-local, cultural, weird real-user tables
  { label: 'chai tapri tabs', sql: 'SELECT * FROM chai_tapri_tabs LIMIT 10;', dialect: 'PostgreSQL' },
  { label: 'diwali sweet boxes', sql: 'SELECT * FROM diwali_sweet_boxes LIMIT 10;', dialect: 'MySQL' },
  { label: 'cricket ipl auctions', sql: 'SELECT * FROM cricket_ipl_auctions LIMIT 10;', dialect: 'PostgreSQL' },
  { label: 'biryani cloud kitchens', sql: 'SELECT * FROM biryani_cloud_kitchens LIMIT 10;', dialect: 'SQLite' },
  { label: 'auto rickshaw rides', sql: 'SELECT * FROM auto_rickshaw_rides LIMIT 10;', dialect: 'PostgreSQL' },
  { label: 'hostel mess menus', sql: 'SELECT * FROM hostel_mess_menus LIMIT 10;', dialect: 'MySQL' },
  { label: 'saree loom batches', sql: 'SELECT * FROM saree_loom_batches LIMIT 10;', dialect: 'PostgreSQL' },
  { label: 'temple donations', sql: 'SELECT * FROM temple_donations LIMIT 10;', dialect: 'SQLite' },
  { label: 'tuition coaching batches', sql: 'SELECT * FROM tuition_coaching_batches LIMIT 10;', dialect: 'PostgreSQL' },
  { label: 'pothole complaints', sql: 'SELECT * FROM pothole_complaints LIMIT 10;', dialect: 'PostgreSQL' },
  { label: 'monsoon drainage sensors', sql: 'SELECT * FROM monsoon_drainage_sensors LIMIT 10;', dialect: 'SQLite' },
  { label: 'metro card swipes', sql: 'SELECT * FROM metro_card_swipes LIMIT 10;', dialect: 'MySQL' },
  { label: 'wedding catering bookings', sql: 'SELECT * FROM wedding_catering_bookings LIMIT 10;', dialect: 'PostgreSQL' },
  { label: 'astrology birth charts', sql: 'SELECT * FROM astrology_birth_charts LIMIT 10;', dialect: 'SQLite' },
  { label: 'ayurveda prescriptions', sql: 'SELECT * FROM ayurveda_prescriptions LIMIT 10;', dialect: 'PostgreSQL' },
  // Gen-Z, niche, absurd, hobby, modern SaaS
  { label: 'kpop photocards', sql: 'SELECT * FROM kpop_photocards LIMIT 10;', dialect: 'PostgreSQL' },
  { label: 'sneaker resale drops', sql: 'SELECT * FROM sneaker_resale_drops LIMIT 10;', dialect: 'MySQL' },
  { label: 'anime cosplay rentals', sql: 'SELECT * FROM anime_cosplay_rentals LIMIT 10;', dialect: 'SQLite' },
  { label: 'haunted airbnb stays', sql: 'SELECT * FROM haunted_airbnb_stays LIMIT 10;', dialect: 'PostgreSQL' },
  { label: 'cat cafe adoptions', sql: 'SELECT * FROM cat_cafe_adoptions LIMIT 10;', dialect: 'MySQL' },
  { label: 'crypto rug pulls', sql: 'SELECT * FROM crypto_rug_pulls LIMIT 10;', dialect: 'PostgreSQL' },
  { label: 'pottery kiln firings', sql: 'SELECT * FROM pottery_kiln_firings LIMIT 10;', dialect: 'SQLite' },
  { label: 'drone crop spraying', sql: 'SELECT * FROM drone_crop_spraying LIMIT 10;', dialect: 'PostgreSQL' },
  { label: 'gaming cafe pcs', sql: 'SELECT * FROM gaming_cafe_pcs LIMIT 10;', dialect: 'SSMS' },
  { label: 'laundry pickup bags', sql: 'SELECT * FROM laundry_pickup_bags LIMIT 10;', dialect: 'SQLite' },
  { label: 'ev battery swaps', sql: 'SELECT * FROM ev_battery_swaps LIMIT 10;', dialect: 'PostgreSQL' },
  { label: 'solar inverter telemetry', sql: 'SELECT * FROM solar_inverter_telemetry LIMIT 10;', dialect: 'PostgreSQL' },
  { label: 'cold storage vaccines', sql: 'SELECT * FROM cold_storage_vaccines LIMIT 10;', dialect: 'MySQL' },
  { label: 'blood bank platelets', sql: 'SELECT * FROM blood_bank_platelets LIMIT 10;', dialect: 'PostgreSQL' },
  { label: 'mutual fund sips', sql: 'SELECT * FROM mutual_fund_sips LIMIT 10;', dialect: 'PostgreSQL' },
  { label: 'gym supplement stacks', sql: 'SELECT * FROM gym_supplement_stacks LIMIT 10;', dialect: 'SQLite' },
  { label: 'flea market stalls', sql: 'SELECT * FROM flea_market_stalls LIMIT 10;', dialect: 'MySQL' },
  { label: 'street food carts', sql: 'SELECT * FROM street_food_carts LIMIT 10;', dialect: 'PostgreSQL' },
  { label: 'tattoo coverups', sql: 'SELECT * FROM tattoo_coverups LIMIT 10;', dialect: 'SQLite' },
  { label: 'podcast sponsorships', sql: 'SELECT * FROM podcast_sponsorships LIMIT 10;', dialect: 'PostgreSQL' },
  { label: 'escape room sessions', sql: 'SELECT * FROM escape_room_sessions LIMIT 10;', dialect: 'PostgreSQL' },
  { label: 'aquarium coral tanks', sql: 'SELECT * FROM aquarium_coral_tanks LIMIT 10;', dialect: 'SQLite' },
  { label: 'dog grooming appointments', sql: 'SELECT * FROM dog_grooming_appointments LIMIT 10;', dialect: 'MySQL' },
  { label: 'food truck festivals', sql: 'SELECT * FROM food_truck_festivals LIMIT 10;', dialect: 'PostgreSQL' },
  { label: 'mushroom farm harvests', sql: 'SELECT * FROM mushroom_farm_harvests LIMIT 10;', dialect: 'SQLite' },
  { label: 'vinyl record pressings', sql: 'SELECT * FROM vinyl_record_pressings LIMIT 10;', dialect: 'PostgreSQL' },
  { label: 'thrift store jackets', sql: 'SELECT * FROM thrift_store_jackets LIMIT 10;', dialect: 'MySQL' },
  { label: 'glamping tent bookings', sql: 'SELECT * FROM glamping_tent_bookings LIMIT 10;', dialect: 'PostgreSQL' },
  { label: 'ski lift passes', sql: 'SELECT * FROM ski_lift_passes LIMIT 10;', dialect: 'SSMS' },
  { label: 'surfboard rentals', sql: 'SELECT * FROM surfboard_rentals LIMIT 10;', dialect: 'SQLite' },
  { label: 'paragliding flights', sql: 'SELECT * FROM paragliding_flights LIMIT 10;', dialect: 'PostgreSQL' },
  { label: 'drone light shows', sql: 'SELECT * FROM drone_light_shows LIMIT 10;', dialect: 'MySQL' },
  { label: 'boardgame cafe tables', sql: 'SELECT * FROM boardgame_cafe_tables LIMIT 10;', dialect: 'PostgreSQL' },
  { label: 'scuba dive logs', sql: 'SELECT * FROM scuba_dive_logs LIMIT 10;', dialect: 'SQLite' },
  { label: 'bakery sourdough batches', sql: 'SELECT * FROM bakery_sourdough_batches LIMIT 10;', dialect: 'PostgreSQL' },
  // Messy/abbreviated/weird user inputs
  { label: 'short slang tbl', sql: 'SELECT * FROM xyz_logs LIMIT 5;', dialect: 'PostgreSQL' },
  { label: 'v2 suffix join', sql: 'SELECT a.id, b.amount FROM users_v2 a JOIN payments_v2 b ON a.id = b.user_id LIMIT 10;', dialect: 'PostgreSQL' },
  { label: 'double-underscore weird', sql: 'SELECT * FROM my__weird__records LIMIT 5;', dialect: 'SQLite' },
  { label: '3-way join revenue', sql: 'SELECT c.name, COUNT(o.id) AS orders, ROUND(SUM(oi.line_total), 2) AS total_rev FROM customers c JOIN orders o ON c.id = o.customer_id JOIN order_items oi ON o.id = oi.order_id GROUP BY c.name ORDER BY total_rev DESC LIMIT 10;', dialect: 'PostgreSQL' },
  { label: 'self-join hierarchy', sql: 'SELECT e.name AS employee, m.name AS manager FROM employees e LEFT JOIN employees m ON e.manager_id = m.id LIMIT 10;', dialect: 'PostgreSQL' },
  { label: 'window rank partition', sql: 'SELECT department, name, salary, DENSE_RANK() OVER (PARTITION BY department ORDER BY salary DESC) AS rnk FROM staff LIMIT 15;', dialect: 'PostgreSQL' },
  { label: 'cte + aggregation', sql: 'WITH paid AS (SELECT customer_id, total_usd FROM orders WHERE status = \'paid\') SELECT customer_id, SUM(total_usd) AS spend FROM paid GROUP BY customer_id ORDER BY spend DESC LIMIT 10;', dialect: 'PostgreSQL' },
  { label: 'left join orphan check', sql: 'SELECT c.id, c.name, o.id AS order_id FROM customers c LEFT JOIN orders o ON c.id = o.customer_id LIMIT 15;', dialect: 'MySQL' },
  { label: 'tsql top', sql: 'SELECT TOP 5 name, email FROM buyers;', dialect: 'SSMS' },
  { label: 'null-safe div zero', sql: 'SELECT id, total_usd / NULLIF(0, 0) AS safe_div FROM orders LIMIT 5;', dialect: 'SQLite' },
];

describe('Brutal Real-User & Unthinkable-Table Audit', () => {
  it('survives 60 wildly unthinkable tables & joins with zero crashes, zero NaN/Infinity/object garbage', async () => {
    const failures: string[] = [];
    const garbageCells: string[] = [];

    for (const testCase of UNTHINKABLE_USER_QUERIES) {
      const ex = new SQLExecutor();
      try {
        await ex.init();
        const res = await ex.execute(testCase.sql, testCase.dialect, { rowsPerTable: 15 });
        if (!res.ok) {
          failures.push(`${testCase.label}: ${res.message}`);
          continue;
        }
        if (res.columns.length === 0) {
          failures.push(`${testCase.label}: returned 0 columns`);
        }
        for (const row of res.rows) {
          for (let i = 0; i < row.length; i++) {
            const v = row[i];
            if (typeof v === 'number' && !Number.isFinite(v)) {
              garbageCells.push(`${testCase.label}.${res.columns[i]}=${v}`);
            } else if (typeof v === 'string' && (v === 'undefined' || v === '[object Object]' || v === 'NaN')) {
              garbageCells.push(`${testCase.label}.${res.columns[i]}=${v}`);
            }
          }
        }
      } catch (err) {
        failures.push(`${testCase.label}: THREW ${err instanceof Error ? err.message : String(err)}`);
      } finally {
        ex.dispose();
      }
    }

    if (failures.length) console.error('UNTHINKABLE FAILURES:\n' + failures.join('\n'));
    if (garbageCells.length) console.error('GARBAGE CELLS:\n' + garbageCells.join('\n'));
    expect(failures).toEqual([]);
    expect(garbageCells).toEqual([]);
  }, 60_000);

  it('produces zero DVM/MD/PhD honorifics on regular customer/buyer/employee tables', async () => {
    const badNames: string[] = [];
    for (const tbl of ['customers', 'users', 'buyers', 'employees', 'clients', 'members']) {
      const ex = new SQLExecutor();
      await ex.init();
      try {
        const res = await ex.execute(`SELECT name FROM ${tbl} LIMIT 100;`, 'PostgreSQL', { rowsPerTable: 100 });
        expect(res.ok, `${tbl} failed`).toBe(true);
        if (res.ok) {
          for (const row of res.rows) {
            const name = String(row[0] ?? '');
            if (HONORIFIC_RE.test(name)) badNames.push(`${tbl}: ${name}`);
          }
        }
      } finally {
        ex.dispose();
      }
    }
    if (badNames.length) console.error('HONORIFIC LEAKS:', badNames);
    expect(badNames).toEqual([]);
  }, 30_000);

  it('enforces 100% deterministic output across repeated runs & fixes Math.random() in correlator', () => {
    const r1 = correlateRow({ created_at: '2026-05-10 12:00:00', updated_at: '2026-01-01 00:00:00', total_usd: 120, total_amount: 999 }, 'orders');
    const r2 = correlateRow({ created_at: '2026-05-10 12:00:00', updated_at: '2026-01-01 00:00:00', total_usd: 120, total_amount: 999 }, 'orders');
    expect(r1).toEqual(r2);
    expect(r1.total_amount).toBe(120);
    expect(new Date(r1.updated_at).getTime()).toBeGreaterThanOrEqual(new Date(r1.created_at).getTime());
  });

  it('reconciles cross-table temporal ordering, refund <= payment, and order total = SUM(line items)', () => {
    const customers = [{ id: 1, signup_date: '2026-06-15' }];
    const orders = [{ id: 10, customer_id: 1, order_date: '2025-01-01', total_amount: 999, total_usd: 888 }];
    const orderItems = [
      { id: 100, order_id: 10, line_total: 40.5 },
      { id: 101, order_id: 10, line_total: 59.5 },
    ];
    const payments = [{ id: 500, amount: 80 }];
    const refunds = [{ id: 600, payment_id: 500, refund_amount: 250 }];

    const store = new Map<string, Record<string, any>[]>([
      ['customers', customers],
      ['orders', orders],
      ['order_items', orderItems],
      ['payments', payments],
      ['refunds', refunds],
    ]);

    reconcileCrossTableInvariants(store, [
      { parentTable: 'customers', childTable: 'orders', parentColumns: ['id'], childColumns: ['customer_id'] },
      { parentTable: 'orders', childTable: 'order_items', parentColumns: ['id'], childColumns: ['order_id'] },
      { parentTable: 'payments', childTable: 'refunds', parentColumns: ['id'], childColumns: ['payment_id'] },
    ]);

    expect(new Date(orders[0].order_date).getTime()).toBeGreaterThanOrEqual(new Date(customers[0].signup_date).getTime());
    expect(orders[0].total_amount).toBe(100);
    expect(orders[0].total_usd).toBe(100);
    expect(refunds[0].refund_amount).toBeLessThanOrEqual(payments[0].amount);
  });

  it('transpiles UNPIVOT, FETCH FIRST, OFFSET FETCH NEXT, and GENERATE_SERIES safely', () => {
    const unpvt = transpileDialectSugar('SELECT * FROM quarterly_sales UNPIVOT (revenue FOR quarter IN (q1, q2, q3))');
    expect(unpvt).toContain('UNION ALL');
    expect(unpvt).toContain("'q1'");

    const fetchOnly = transpileDialectSugar('SELECT * FROM orders FETCH FIRST 5 ROWS ONLY;');
    expect(fetchOnly).toContain('LIMIT 5');

    const offsetFetch = transpileDialectSugar('SELECT * FROM orders OFFSET 10 ROWS FETCH NEXT 5 ROWS ONLY;');
    expect(offsetFetch).toContain('LIMIT 5 OFFSET 10');

    const gs = transpileDialectSugar('SELECT value FROM GENERATE_SERIES(1, 5);');
    expect(gs).toContain('WITH RECURSIVE');
  });

  it('batches INSERT statements safely and sanitizes NaN/Infinity/objects', () => {
    const rows = Array.from({ length: 120 }, (_, i) => ({
      id: i + 1,
      score: i === 5 ? NaN : i === 6 ? Infinity : i * 1.5,
      note: i === 7 ? "it's ok" : 'clean',
    }));
    const stmts = generateInsertSql('bench', ['id', 'score', 'note'], rows, 50);
    expect(stmts.length).toBe(3); // 50 + 50 + 20
    expect(stmts[0]).toContain('NULL');
    expect(stmts[0]).toContain("'it''s ok'");
    expect(stmts.join('\n')).not.toContain('NaN');
    expect(stmts.join('\n')).not.toContain('Infinity');
  });

  it('executes 500-row JOIN + aggregation quickly with batched inserts & FK indexes', async () => {
    const ex = new SQLExecutor();
    await ex.init();
    try {
      const t0 = performance.now();
      const res = await ex.execute(
        'SELECT c.name, COUNT(o.id) AS orders, ROUND(SUM(o.total_usd), 2) AS revenue FROM customers c JOIN orders o ON c.id = o.customer_id GROUP BY c.name ORDER BY revenue DESC LIMIT 20;',
        'PostgreSQL',
        { rowsPerTable: 500 }
      );
      const elapsed = performance.now() - t0;
      expect(res.ok).toBe(true);
      if (res.ok) expect(res.rows.length).toBeGreaterThan(0);
      expect(elapsed).toBeLessThan(3000);
      console.log(`[Perf Benchmark] 500 rows/table JOIN+GROUP BY: ${elapsed.toFixed(1)} ms`);
    } finally {
      ex.dispose();
    }
  }, 20_000);

  it('creates automatic FK indexes and produces clean domain rows for wildly niche tables', async () => {
    const ex = new SQLExecutor();
    await ex.init();
    try {
      const joinRes = await ex.execute(
        'SELECT c.name, o.total_usd, o.total_amount FROM customers c JOIN orders o ON c.id = o.customer_id LIMIT 5;',
        'PostgreSQL',
        { rowsPerTable: 40 }
      );
      expect(joinRes.ok).toBe(true);
      const planRes = await ex.execute(
        'EXPLAIN QUERY PLAN SELECT * FROM orders WHERE customer_id = 1;',
        'SQLite'
      );
      console.log('[FK Index Plan Raw]', JSON.stringify(planRes));
      expect(planRes.ok).toBe(true);
      const planText = planRes.ok ? JSON.stringify(planRes.rows) : '';
      expect(planText.toUpperCase()).toContain('INDEX');

      // Print human-readable samples of 10 wildly unthinkable tables to verify real-world relevance
      const spotChecks = [
        'chai_tapri_tabs',
        'cricket_ipl_auctions',
        'biryani_cloud_kitchens',
        'auto_rickshaw_rides',
        'pothole_complaints',
        'crypto_rug_pulls',
        'kpop_photocards',
        'cold_storage_vaccines',
        'ev_battery_swaps',
        'mutual_fund_sips',
      ];
      for (const tbl of spotChecks) {
        const res = await ex.execute(`SELECT * FROM ${tbl} LIMIT 2;`, 'PostgreSQL', { rowsPerTable: 10 });
        expect(res.ok, `${tbl} failed`).toBe(true);
        if (res.ok) {
          console.log(`[Sample ${tbl}] cols=${res.columns.join(',')} row0=${JSON.stringify(res.rows[0])}`);
          if (['chai_tapri_tabs', 'pothole_complaints', 'kpop_photocards'].includes(tbl)) {
            expect(res.columns, `${tbl} fell back to generic template!`).not.toContain('record_code');
            expect(res.columns, `${tbl} fell back to generic template!`).not.toContain('metric_value');
          }
          const vinIdx = res.columns.indexOf('vin');
          if (vinIdx !== -1) {
            expect(String(res.rows[0][vinIdx])).toMatch(/^[A-HJ-NPR-Z0-9]{17}$/);
          }
        }
      }
    } finally {
      ex.dispose();
    }
  }, 30_000);
});
