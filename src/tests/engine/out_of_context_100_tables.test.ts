import { describe, expect, it } from 'vitest';
import { SQLExecutor } from '../../engine/executor';

const SLOP_HASH_RE = /\b[A-Za-z]+\s+#\d{2,4}\b/;
const LATIN_SLOP_RE = /\b(lorem|ipsum|dolor|consectetur|adipiscing|elit|sed do)\b/i;
const GENERIC_COL_NAMES = new Set([
  'operational_tier',
  'operational_status',
  'last_calibrated_at',
  'utilization_pct',
]);

interface CaseDef {
  id: number;
  table: string;
  sql: string;
  minRows?: number;
  checkRow?: (row: Record<string, any>) => boolean;
}

const OUT_OF_CONTEXT_CASES: CaseDef[] = [
  // ── 1..30: Truly Quirk / Out-of-Context Real-World Domains (SELECT *) ──────
  { id: 1, table: 'beehive_colonies', sql: 'SELECT * FROM beehive_colonies' },
  { id: 2, table: 'espresso_shots', sql: 'SELECT * FROM espresso_shots' },
  { id: 3, table: 'volcano_eruptions', sql: 'SELECT * FROM volcano_eruptions' },
  { id: 4, table: 'bonsai_trees', sql: 'SELECT * FROM bonsai_trees' },
  { id: 5, table: 'origami_patterns', sql: 'SELECT * FROM origami_patterns' },
  { id: 6, table: 'tattoo_appointments', sql: 'SELECT * FROM tattoo_appointments' },
  { id: 7, table: 'skateboard_decks', sql: 'SELECT * FROM skateboard_decks' },
  { id: 8, table: 'sushi_platters', sql: 'SELECT * FROM sushi_platters' },
  { id: 9, table: 'aurora_sightings', sql: 'SELECT * FROM aurora_sightings' },
  { id: 10, table: 'glacier_retreat', sql: 'SELECT * FROM glacier_retreat' },
  { id: 11, table: 'submarine_dives', sql: 'SELECT * FROM submarine_dives' },
  { id: 12, table: 'lighthouse_signals', sql: 'SELECT * FROM lighthouse_signals' },
  { id: 13, table: 'vinyl_pressings', sql: 'SELECT * FROM vinyl_pressings' },
  { id: 14, table: 'alchemy_potions', sql: 'SELECT * FROM alchemy_potions' },
  { id: 15, table: 'clockwork_gears', sql: 'SELECT * FROM clockwork_gears' },
  { id: 16, table: 'medieval_sieges', sql: 'SELECT * FROM medieval_sieges' },
  { id: 17, table: 'tarot_readings', sql: 'SELECT * FROM tarot_readings' },
  { id: 18, table: 'carnival_rides', sql: 'SELECT * FROM carnival_rides' },
  { id: 19, table: 'falconry_flights', sql: 'SELECT * FROM falconry_flights' },
  { id: 20, table: 'mushroom_foraging', sql: 'SELECT * FROM mushroom_foraging' },
  { id: 21, table: 'sourdough_starters', sql: 'SELECT * FROM sourdough_starters' },
  { id: 22, table: 'meteor_showers', sql: 'SELECT * FROM meteor_showers' },
  { id: 23, table: 'calligraphy_inks', sql: 'SELECT * FROM calligraphy_inks' },
  { id: 24, table: 'shipwreck_cargos', sql: 'SELECT * FROM shipwreck_cargos' },
  { id: 25, table: 'ceramic_kilns', sql: 'SELECT * FROM ceramic_kilns' },
  { id: 26, table: 'jazz_sessions', sql: 'SELECT * FROM jazz_sessions' },
  { id: 27, table: 'comic_issues', sql: 'SELECT * FROM comic_issues' },
  { id: 28, table: 'sneaker_drops', sql: 'SELECT * FROM sneaker_drops' },
  { id: 29, table: 'exoplanet_transits', sql: 'SELECT * FROM exoplanet_transits' },
  { id: 30, table: 'f1_pit_stops', sql: 'SELECT * FROM f1_pit_stops' },

  // ── 31..60: Specialized Enterprise, Scientific & Vertical Tables ───────────
  { id: 31, table: 'telemetry_heartbeats', sql: 'SELECT * FROM telemetry_heartbeats' },
  { id: 32, table: 'payment_chargebacks', sql: 'SELECT * FROM payment_chargebacks' },
  { id: 33, table: 'webhook_deliveries', sql: 'SELECT * FROM webhook_deliveries' },
  { id: 34, table: 'inventory_shrinkage', sql: 'SELECT * FROM inventory_shrinkage' },
  { id: 35, table: 'hospital_triages', sql: 'SELECT * FROM hospital_triages' },
  { id: 36, table: 'customs_declarations', sql: 'SELECT * FROM customs_declarations' },
  { id: 37, table: 'patent_filings', sql: 'SELECT * FROM patent_filings' },
  { id: 38, table: 'lease_renewals', sql: 'SELECT * FROM lease_renewals' },
  { id: 39, table: 'student_scholarships', sql: 'SELECT * FROM student_scholarships' },
  { id: 40, table: 'flight_layovers', sql: 'SELECT * FROM flight_layovers' },
  { id: 41, table: 'ad_impressions', sql: 'SELECT * FROM ad_impressions' },
  { id: 42, table: 'freight_manifests', sql: 'SELECT * FROM freight_manifests' },
  { id: 43, table: 'vaccine_cold_chain', sql: 'SELECT * FROM vaccine_cold_chain' },
  { id: 44, table: 'grid_blackouts', sql: 'SELECT * FROM grid_blackouts' },
  { id: 45, table: 'defi_liquidations', sql: 'SELECT * FROM defi_liquidations' },
  { id: 46, table: 'esports_scrims', sql: 'SELECT * FROM esports_scrims' },
  { id: 47, table: 'marathon_splits', sql: 'SELECT * FROM marathon_splits' },
  { id: 48, table: 'earthquake_aftershocks', sql: 'SELECT * FROM earthquake_aftershocks' },
  { id: 49, table: 'nuclear_coolant_loops', sql: 'SELECT * FROM nuclear_coolant_loops' },
  { id: 50, table: 'podcast_episodes', sql: 'SELECT * FROM podcast_episodes' },
  { id: 51, table: 'cyber_vulnerabilities', sql: 'SELECT * FROM cyber_vulnerabilities' },
  { id: 52, table: 'hotel_concierge_requests', sql: 'SELECT * FROM hotel_concierge_requests' },
  { id: 53, table: 'reef_bleaching_surveys', sql: 'SELECT * FROM reef_bleaching_surveys' },
  { id: 54, table: 'telescope_calibrations', sql: 'SELECT * FROM telescope_calibrations' },
  { id: 55, table: 'aquarium_feedings', sql: 'SELECT * FROM aquarium_feedings' },
  { id: 56, table: 'bakery_fermentations', sql: 'SELECT * FROM bakery_fermentations' },
  { id: 57, table: 'chess_openings', sql: 'SELECT * FROM chess_openings' },
  { id: 58, table: 'vintage_watches', sql: 'SELECT * FROM vintage_watches' },
  { id: 59, table: 'gallery_exhibitions', sql: 'SELECT * FROM gallery_exhibitions' },
  { id: 60, table: 'biotech_assays', sql: 'SELECT * FROM biotech_assays' },

  // ── 61..75: Structural Archetypes, ML Typos & Column-Targeted Queries ──────
  { id: 61, table: 'billing_audit_logs', sql: 'SELECT * FROM billing_audit_logs' },
  { id: 62, table: 'turbine_sensor_readings', sql: 'SELECT * FROM turbine_sensor_readings' },
  { id: 63, table: 'student_to_course_mapping', sql: 'SELECT * FROM student_to_course_mapping' },
  { id: 64, table: 'author_book_bridge', sql: 'SELECT * FROM author_book_bridge' },
  { id: 65, table: 'cusotmers', sql: 'SELECT * FROM cusotmers' },
  { id: 66, table: 'invocie_records', sql: 'SELECT * FROM invocie_records' },
  { id: 67, table: 'drone_deliveries', sql: 'SELECT id, payload_kg, route_zone, status FROM drone_deliveries' },
  { id: 68, table: 'yoga_retreats', sql: 'SELECT id, studio_name, country, price_usd, seats_left FROM yoga_retreats' },
  { id: 69, table: 'wind_turbines', sql: 'SELECT id, blade_length_m, region, output_mw FROM wind_turbines' },
  { id: 70, table: 'museum_paintings', sql: 'SELECT id, title, artist_name, appraisal_usd, era FROM museum_paintings' },
  { id: 71, table: 'podcast_sponsors', sql: 'SELECT id, sponsor_name, cpm_rate, campaign_tier FROM podcast_sponsors' },
  { id: 72, table: 'glider_launches', sql: 'SELECT id, pilot_name, max_altitude_m, duration_mins FROM glider_launches' },
  { id: 73, table: 'botanical_orchids', sql: 'SELECT id, species_name, humidity_pct, bloom_season FROM botanical_orchids' },
  { id: 74, table: 'crypto_airdrops', sql: 'SELECT id, token_symbol, wallet_count, claimed_pct FROM crypto_airdrops' },
  { id: 75, table: 'ramen_popups', sql: 'SELECT id, broth_style, bowl_price_usd, city FROM ramen_popups' },

  // ── 76..90: Filtering, Negative Predicates, IS NOT NULL & Auto-LIMIT ───────
  {
    id: 76,
    table: 'solar_inverters',
    sql: "SELECT * FROM solar_inverters WHERE operational_state != 'MAINTENANCE_CURTAILED' AND power_output_mw > 50",
    minRows: 3,
    checkRow: (r) => r.operational_state !== 'MAINTENANCE_CURTAILED' && Number(r.power_output_mw) > 50,
  },
  {
    id: 77,
    table: 'cricket_fixtures',
    sql: "SELECT id, venue_city, match_status FROM cricket_fixtures WHERE match_status NOT IN ('CANCELLED', 'POSTPONED') AND venue_city IS NOT NULL",
    minRows: 5,
    checkRow: (r) => !['CANCELLED', 'POSTPONED'].includes(String(r.match_status)) && r.venue_city != null,
  },
  {
    id: 78,
    table: 'coffee_roasteries',
    sql: "SELECT id, origin_region, quality_score FROM coffee_roasteries WHERE quality_score >= 88 AND origin_region LIKE '%Colombia%'",
    minRows: 3,
    checkRow: (r) => Number(r.quality_score) >= 88 && String(r.origin_region).includes('Colombia'),
  },
  {
    id: 79,
    table: 'cyber_incidents',
    sql: "SELECT id, severity_level, cvss_score FROM cyber_incidents WHERE severity_level IN ('CRITICAL', 'HIGH') AND cvss_score BETWEEN 7.0 AND 9.8",
    minRows: 3,
    checkRow: (r) => ['CRITICAL', 'HIGH'].includes(String(r.severity_level)) && Number(r.cvss_score) >= 7.0 && Number(r.cvss_score) <= 9.8,
  },
  {
    id: 80,
    table: 'apartment_listings',
    sql: 'SELECT * FROM apartment_listings LIMIT 45',
    minRows: 45,
  },
  {
    id: 81,
    table: 'astronomy_catalog',
    sql: "SELECT id, classification, distance_value FROM astronomy_catalog WHERE classification != 'Deep Space Probe' LIMIT 35",
    minRows: 25,
    checkRow: (r) => r.classification !== 'Deep Space Probe',
  },
  {
    id: 82,
    table: 'freight_containers',
    sql: "SELECT id, origin_port, customs_status, weight_kg FROM freight_containers WHERE customs_status <> 'HELD_AT_PORT' AND weight_kg BETWEEN 1000 AND 25000",
    minRows: 3,
    checkRow: (r) => r.customs_status !== 'HELD_AT_PORT' && Number(r.weight_kg) >= 1000 && Number(r.weight_kg) <= 25000,
  },
  {
    id: 83,
    table: 'ski_resorts',
    sql: "SELECT id, region, snow_depth_cm, lift_status FROM ski_resorts WHERE lift_status = 'OPEN' AND snow_depth_cm >= 120",
    minRows: 4,
    checkRow: (r) => r.lift_status === 'OPEN' && Number(r.snow_depth_cm) >= 120,
  },
  {
    id: 84,
    table: 'violin_luthiers',
    sql: "SELECT id, workshop_city, varnish_style, wood_age_years FROM violin_luthiers WHERE wood_age_years > 25 AND workshop_city IS NOT NULL",
    minRows: 3,
    checkRow: (r) => Number(r.wood_age_years) > 25 && r.workshop_city != null,
  },
  {
    id: 85,
    table: 'submarine_cables',
    sql: "SELECT id, ocean_basin, capacity_tbps, state FROM submarine_cables WHERE state = 'ACTIVE' AND capacity_tbps >= 80",
    minRows: 4,
    checkRow: (r) => r.state === 'ACTIVE' && Number(r.capacity_tbps) >= 80,
  },

  // ── 86..100: GROUP BY + HAVING COUNT & Multi-Table JOIN Cohorts ────────────
  {
    id: 86,
    table: 'roastery_batches',
    sql: 'SELECT origin_country, COUNT(*) AS batch_total FROM roastery_batches GROUP BY origin_country HAVING COUNT(*) >= 3',
    minRows: 2,
    checkRow: (r) => Number(r.batch_total) >= 3,
  },
  {
    id: 87,
    table: 'gaming_clans',
    sql: 'SELECT region_server, COUNT(*) AS active_squads, AVG(mmr_rating) AS avg_mmr FROM gaming_clans GROUP BY region_server HAVING COUNT(*) >= 4',
    minRows: 2,
    checkRow: (r) => Number(r.active_squads) >= 4,
  },
  {
    id: 88,
    table: 'saas_subscriptions',
    sql: 'SELECT plan_tier, COUNT(*) AS seats, SUM(mrr_usd) AS total_mrr FROM saas_subscriptions GROUP BY plan_tier HAVING COUNT(*) >= 4',
    minRows: 2,
    checkRow: (r) => Number(r.seats) >= 4,
  },
  {
    id: 89,
    table: 'wildlife_rangers',
    sql: "SELECT biome_zone, COUNT(*) AS patrol_count FROM wildlife_rangers WHERE status = 'ON_DUTY' GROUP BY biome_zone HAVING COUNT(*) >= 3",
    minRows: 1,
    checkRow: (r) => Number(r.patrol_count) >= 3,
  },
  {
    id: 90,
    table: 'film_festivals',
    sql: 'SELECT category, COUNT(*) AS entries FROM film_festivals GROUP BY category HAVING COUNT(*) >= 4',
    minRows: 2,
    checkRow: (r) => Number(r.entries) >= 4,
  },
  {
    id: 91,
    table: 'vineyards+wine_bottles',
    sql: "SELECT v.region, COUNT(*) AS bottle_count FROM vineyards v JOIN wine_bottles b ON v.id = b.vineyard_id WHERE v.region = 'Napa Valley' GROUP BY v.region HAVING COUNT(*) >= 3",
    minRows: 1,
    checkRow: (r) => r.region === 'Napa Valley' && Number(r.bottle_count) >= 3,
  },
  {
    id: 92,
    table: 'architect_firms+blueprints',
    sql: "SELECT f.studio_city, COUNT(b.id) AS total_designs FROM architect_firms f JOIN blueprints b ON f.id = b.architect_firm_id GROUP BY f.studio_city HAVING COUNT(b.id) >= 3",
    minRows: 2,
    checkRow: (r) => Number(r.total_designs) >= 3,
  },
  {
    id: 93,
    table: 'observatories+sky_scans',
    sql: "SELECT o.name, s.wavelength_nm, s.signal_quality FROM observatories o JOIN sky_scans s ON o.id = s.observatory_id WHERE o.hemisphere = 'Southern' AND s.signal_quality >= 85",
    minRows: 3,
    checkRow: (r) => Number(r.signal_quality) >= 85,
  },
  {
    id: 94,
    table: 'bakeries+pastry_orders',
    sql: "SELECT b.city, p.item_name, p.total_usd FROM bakeries b, pastry_orders p WHERE b.id = p.bakery_id AND b.city = 'Paris' AND p.total_usd >= 20",
    minRows: 3,
    checkRow: (r) => r.city === 'Paris' && Number(r.total_usd) >= 20,
  },
  {
    id: 95,
    table: 'warehouses_v2+pallet_moves',
    sql: "SELECT w.warehouse_code, m.weight_kg FROM warehouses_v2 w JOIN pallet_moves m ON w.warehouse_code = m.warehouse_code WHERE m.weight_kg >= 500",
    minRows: 4,
    checkRow: (r) => String(r.warehouse_code).length > 0 && Number(r.weight_kg) >= 500,
  },
  {
    id: 96,
    table: 'racing_teams+pit_crew_logs',
    sql: "SELECT t.team_or_club, l.event_type, l.status FROM racing_teams t LEFT JOIN pit_crew_logs l ON t.id = l.racing_team_id WHERE t.season_year = 2026",
    minRows: 3,
  },
  {
    id: 97,
    table: 'tea_estates+harvest_lots',
    sql: "SELECT e.origin_region, h.grade_score FROM tea_estates e JOIN harvest_lots h ON e.id = h.tea_estate_id WHERE e.origin_region = 'Darjeeling' AND h.grade_score >= 90",
    minRows: 3,
    checkRow: (r) => r.origin_region === 'Darjeeling' && Number(r.grade_score) >= 90,
  },
  {
    id: 98,
    table: 'podcast_shows+episode_drops',
    sql: "SELECT s.title, d.duration_seconds, d.stream_count FROM podcast_shows s JOIN episode_drops d ON s.id = d.podcast_show_id WHERE d.stream_count > 100000",
    minRows: 3,
    checkRow: (r) => Number(r.stream_count) > 100000,
  },
  {
    id: 99,
    table: 'robotics_labs+actuator_tests',
    sql: "SELECT l.lab_city, a.torque_nm, a.pass_status FROM robotics_labs l JOIN actuator_tests a ON l.id = a.robotics_lab_id WHERE a.pass_status = 'PASSED' AND a.torque_nm >= 45",
    minRows: 3,
    checkRow: (r) => r.pass_status === 'PASSED' && Number(r.torque_nm) >= 45,
  },
  {
    id: 100,
    table: 'geology_surveys+core_samples',
    sql: "SELECT g.basin_name, c.depth_meters, c.mineral_grade FROM geology_surveys g JOIN core_samples c ON g.id = c.geology_survey_id WHERE c.depth_meters BETWEEN 400 AND 1200",
    minRows: 3,
    checkRow: (r) => Number(r.depth_meters) >= 400 && Number(r.depth_meters) <= 1200,
  },
];

describe('Table Generation Engine 2.0 — 100 Out-of-Context Table Audit', () => {
  it('executes, infers clean non-slop schemas, and returns accurate results for all 100 out-of-context tables', async () => {
    expect(OUT_OF_CONTEXT_CASES.length).toBe(100);

    const exec = new SQLExecutor();
    await exec.init();

    const genericSchemas: string[] = [];
    const slopAlerts: string[] = [];
    const failures: string[] = [];
    let passedCount = 0;

    for (const tc of OUT_OF_CONTEXT_CASES) {
      exec.reset();
      const res = await exec.execute(tc.sql, 'MySQL');

      if (!res.ok) {
        failures.push(`#${tc.id} (${tc.table}): SQL error -> ${res.message}`);
        continue;
      }

      const cols = res.columns || [];
      const rows = res.rows || [];
      const minExpected = tc.minRows ?? 5;

      if (rows.length < minExpected) {
        failures.push(`#${tc.id} (${tc.table}): expected >=${minExpected} rows, got ${rows.length}`);
        continue;
      }

      if (tc.sql.startsWith('SELECT *') && cols.length < 5) {
        failures.push(`#${tc.id} (${tc.table}): thin schema (${cols.length} cols: ${cols.join(', ')})`);
        continue;
      }

      const colObjs = rows.map((r) => {
        const obj: Record<string, any> = {};
        cols.forEach((c, idx) => { obj[c] = r[idx]; });
        return obj;
      });

      if (tc.checkRow) {
        const badIdx = colObjs.findIndex((obj) => !tc.checkRow!(obj));
        if (badIdx !== -1) {
          failures.push(`#${tc.id} (${tc.table}): predicate check failed on row ${badIdx}: ${JSON.stringify(colObjs[badIdx])}`);
          continue;
        }
      }

      // Check for generic schema signatures or string slop
      let rowHasSlop = false;
      for (const col of cols) {
        if (GENERIC_COL_NAMES.has(col.toLowerCase())) {
          slopAlerts.push(`#${tc.id} (${tc.table}): generic fallback column "${col}"`);
          rowHasSlop = true;
        }
      }
      if (tc.sql.startsWith('SELECT *') && cols.includes('rating_score') && cols.includes('category') && cols.includes('recorded_at')) {
        genericSchemas.push(`#${tc.id} ${tc.table} -> [${cols.join(', ')}]`);
      }

      if (tc.id <= 66 || tc.id >= 86) {
        const preview = Object.fromEntries(cols.slice(0, 6).map((c, idx) => [c, rows[0][idx]]));
        console.info(`  #${tc.id} ${tc.table}: cols(${cols.length})=[${cols.join(',')}] sample=${JSON.stringify(preview)}`);
      }

      for (let i = 0; i < Math.min(5, rows.length); i++) {
        for (const cell of rows[i]) {
          if (typeof cell === 'string') {
            if (SLOP_HASH_RE.test(cell) || LATIN_SLOP_RE.test(cell)) {
              slopAlerts.push(`#${tc.id} (${tc.table}): string slop "${cell}"`);
              rowHasSlop = true;
            }
          } else if (typeof cell === 'number' && !Number.isFinite(cell)) {
            failures.push(`#${tc.id} (${tc.table}): NaN/Infinity numeric value`);
            rowHasSlop = true;
          }
        }
      }

      if (!rowHasSlop) passedCount++;
    }

    // Emit detailed audit telemetry so generic schemas / issues are immediately visible
    console.info(`\n[100-Table Audit] Passed=${passedCount}/100 | GenericTemplateHits=${genericSchemas.length} | SlopAlerts=${slopAlerts.length} | Failures=${failures.length}`);
    if (genericSchemas.length > 0) {
      console.info('[GenericTemplateHits]\n' + genericSchemas.join('\n'));
    }
    if (slopAlerts.length > 0) {
      console.warn('[SlopAlerts]\n' + slopAlerts.join('\n'));
    }
    if (failures.length > 0) {
      console.error('[Failures]\n' + failures.join('\n'));
    }

    expect(failures).toEqual([]);
    expect(slopAlerts).toEqual([]);
    expect(passedCount).toBe(100);
  }, 30000);

  it('produces authentic everyday/maternal/civic domain schemas with zero sci-fi slop and accurate typo repair', async () => {
    const exec = new SQLExecutor();
    await exec.init();

    const everydayChecks: Array<{ table: string; expectedCol: string }> = [
      { table: 'pregnancy', expectedCol: 'gestational_week' },
      { table: 'sleep_apnea', expectedCol: 'care_specialty' },
      { table: 'dentist_visits', expectedCol: 'clinician_name' },
      { table: 'wedding_venues', expectedCol: 'guest_count' },
      { table: 'visa_applications', expectedCol: 'docket_ref' },
      { table: 'charity_donations', expectedCol: 'pledge_usd' },
      { table: 'election_ballots', expectedCol: 'jurisdiction' },
      { table: 'car_rentals', expectedCol: 'vin' },
      { table: 'parking_zones', expectedCol: 'corridor_zone' },
      { table: 'tax_filings', expectedCol: 'fiscal_period' },
      { table: 'permit_applications', expectedCol: 'assessed_amount_usd' },
      { table: 'parenting', expectedCol: 'stage' },
    ];

    const SCI_FI_SLOP_RE = /\b(Vertex|Solstice|Cascade|Meridian|Horizon|Nordic)\s+[A-Za-z]+\b/;

    for (const item of everydayChecks) {
      exec.reset();
      const res = await exec.execute(`SELECT * FROM ${item.table} LIMIT 8`, 'MySQL');
      expect(res.ok).toBe(true);
      if (!res.ok) continue;
      expect(res.columns).toContain(item.expectedCol);
      for (const row of res.rows) {
        for (const cell of row) {
          if (typeof cell === 'string') {
            expect(SCI_FI_SLOP_RE.test(cell)).toBe(false);
            expect(SLOP_HASH_RE.test(cell)).toBe(false);
          }
        }
      }
    }

    // Typo resolution via Damerau-Levenshtein tie-breaking: invocie_records -> invoices
    exec.reset();
    const typoRes = await exec.execute('SELECT * FROM invocie_records LIMIT 5', 'MySQL');
    expect(typoRes.ok).toBe(true);
    if (typoRes.ok) {
      const joinedCols = typoRes.columns.join(',').toLowerCase();
      expect(joinedCols).toMatch(/invoice|amount|billing|payment/);
      expect(joinedCols).not.toMatch(/patient|heart_rate/);
    }
  }, 15000);
});
