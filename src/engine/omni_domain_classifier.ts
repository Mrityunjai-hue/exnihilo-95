/**
 * omni_domain_classifier.ts — Omni-Domain Semantic Classifier & Contextual Generator
 *
 * Automatically resolves arbitrary table names (e.g. heart, revenue, pod, galaxy,
 * chess_tournaments, bonsai_trees) to authentic, domain-specific relational schemas
 * with zero generic slop.
 */

import { fakerEN as faker } from '@faker-js/faker';
import { DomainColumnSpec, EXPANDED_DOMAIN_CATALOG } from './domain_catalog_data';
import { OMNI_DOMAINS } from './omni_domain_catalog';
import { normalizeTableName } from './morphology';

export function resolveOmniDomainSchema(rawTableName: string): DomainColumnSpec[];
export function resolveOmniDomainSchema(rawTableName: string, strictOnly: true): DomainColumnSpec[] | null;
export function resolveOmniDomainSchema(rawTableName: string, strictOnly = false): DomainColumnSpec[] | null {
  if (!rawTableName || !rawTableName.trim()) {
    return strictOnly ? null : generateContextualSchema('entity');
  }

  const info = normalizeTableName(rawTableName);
  const { cleanedName, singularName, tokens } = info;
  const lowerRaw = rawTableName.toLowerCase().trim();

  // ── Step 1: Direct Keyword Matching in OMNI_DOMAINS ─────────────────────────
  for (const domain of Object.values(OMNI_DOMAINS)) {
    const isMatch = domain.keywords.some((kw) => {
      const k = kw.toLowerCase();
      return (
        k === lowerRaw ||
        k === cleanedName ||
        k === singularName ||
        tokens.includes(k) ||
        (k.length > 4 && (cleanedName.includes(k) || singularName.includes(k)))
      );
    });

    if (isMatch) {
      return domain.columns;
    }
  }

  // ── Step 2: Existing 50-Domain Catalog Lookup ──────────────────────────────
  for (const key of Object.keys(EXPANDED_DOMAIN_CATALOG)) {
    const spec = EXPANDED_DOMAIN_CATALOG[key];
    const isExact = spec.aliases.some((alias) => {
      const a = alias.toLowerCase();
      return a === lowerRaw || a === cleanedName || a === singularName;
    });
    if (isExact) {
      return spec.columns;
    }
  }

  for (const key of Object.keys(EXPANDED_DOMAIN_CATALOG)) {
    const spec = EXPANDED_DOMAIN_CATALOG[key];
    if (tokens.some((t) => spec.aliases.includes(t) || t === key || t === key.replace(/s$/, ''))) {
      return spec.columns;
    }
  }

  // ── Step 3: Domain-Specific Contextual Generators ──────────────────────────
  const contextualPack = matchContextualDomainPack(singularName, tokens);
  if (contextualPack) {
    return contextualPack;
  }

  // Allow caller pipeline (domain_dictionary.ts) to fall through to ML & Procedural Synthesis
  if (strictOnly) {
    return null;
  }

  // ── Step 4: Morphological Contextual Fallback ──────────────────────────────
  return generateContextualSchema(singularName, tokens);
}

function matchContextualDomainPack(singularName: string, tokens: string[]): DomainColumnSpec[] | null {
  const clean = singularName.replace(/[^a-zA-Z0-9]/g, '').toLowerCase() || 'entity';
  const label = clean.charAt(0).toUpperCase() + clean.slice(1);
  const hasAny = (keys: string[]) => tokens.some((t) => keys.includes(t)) || keys.some((k) => k.length > 4 && clean.includes(k));

  // Food, Agriculture & Beverage
  if (hasAny(['coffee', 'bean', 'roast', 'espresso', 'tea', 'wine', 'beer', 'brew', 'grain', 'crop', 'distillery', 'cocoa', 'vineyard'])) {
    return [
      { name: 'id', logicalType: 'INTEGER', isPrimaryKey: true, fakerGenerator: () => faker.number.int({ min: 101, max: 9999 }) },
      { name: 'origin_region', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Ethiopia Yirgacheffe', 'Colombia Huila', 'Guatemala Antigua', 'Bordeaux Superior', 'Napa Valley Reserve', 'Scottish Highlands']) },
      { name: 'variety_or_blend', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Single Origin Arabica', 'Estate Geisha', 'Bourbon Red', 'Cabernet Sauvignon', 'Single Malt Peated']) },
      { name: 'altitude_meters', logicalType: 'INTEGER', fakerGenerator: () => faker.number.int({ min: 800, max: 2200 }) },
      { name: 'batch_lot_number', logicalType: 'VARCHAR', fakerGenerator: () => `LOT-${faker.string.alphanumeric(6).toUpperCase()}` },
      { name: 'quality_score', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: 82.0, max: 96.5, fractionDigits: 1 }).toFixed(1)) },
      { name: 'price_per_unit_usd', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: 14.5, max: 85.0, fractionDigits: 2 }).toFixed(2)) },
      { name: 'harvest_year', logicalType: 'INTEGER', fakerGenerator: () => faker.helpers.arrayElement([2024, 2025, 2026]) },
    ];
  }

  // Drone, Robotics & Autonomous Systems
  if (hasAny(['drone', 'robot', 'robotic', 'rover', 'autonomous', 'uav', 'agv', 'actuator', 'lidar'])) {
    return [
      { name: 'id', logicalType: 'INTEGER', isPrimaryKey: true, fakerGenerator: () => faker.number.int({ min: 101, max: 9999 }) },
      { name: 'serial_id', logicalType: 'VARCHAR', fakerGenerator: () => `ROB-${faker.string.alphanumeric(8).toUpperCase()}` },
      { name: 'model_name', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Apex Scout UAV-4', 'CyberArm Precision-6X', 'Titan AGV Hauler', 'Perception Rover Mk-II']) },
      { name: 'battery_level_pct', logicalType: 'INTEGER', fakerGenerator: () => faker.number.int({ min: 15, max: 100 }) },
      { name: 'payload_capacity_kg', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: 2.5, max: 45.0, fractionDigits: 1 }).toFixed(1)) },
      { name: 'motor_temperature_c', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: 38.0, max: 74.5, fractionDigits: 1 }).toFixed(1)) },
      { name: 'operating_firmware', logicalType: 'VARCHAR', fakerGenerator: () => `v${faker.number.int({ min: 2, max: 4 })}.${faker.number.int({ min: 1, max: 12 })}.${faker.number.int({ min: 0, max: 9 })}` },
      { name: 'mission_status', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['AUTONOMOUS_PATROL', 'RETURN_TO_BASE', 'ACTIVE_MAPPING', 'CHARGING_DOCK', 'STANDBY']) },
    ];
  }

  // Energy, Solar, Nuclear & Utilities
  if (hasAny(['solar', 'energy', 'power', 'grid', 'turbine', 'battery', 'voltage', 'nuclear', 'panel', 'windfarm', 'ev_charger'])) {
    return [
      { name: 'id', logicalType: 'INTEGER', isPrimaryKey: true, fakerGenerator: () => faker.number.int({ min: 101, max: 9999 }) },
      { name: 'asset_id', logicalType: 'VARCHAR', fakerGenerator: () => `PWR-${faker.string.alphanumeric(6).toUpperCase()}` },
      { name: 'power_output_mw', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: 2.5, max: 450.0, fractionDigits: 2 }).toFixed(2)) },
      { name: 'grid_frequency_hz', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: 49.95, max: 50.05, fractionDigits: 3 }).toFixed(3)) },
      { name: 'capacity_factor_pct', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: 35.0, max: 92.5, fractionDigits: 1 }).toFixed(1)) },
      { name: 'efficiency_rating', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: 0.82, max: 0.98, fractionDigits: 2 }).toFixed(2)) },
      { name: 'substation_node', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Grid North-A1', 'Coastal Array-B4', 'Substation West-09', 'Highland HV-03']) },
      { name: 'operational_state', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['OPTIMAL_GENERATION', 'PEAK_LOAD_DISPATCH', 'MAINTENANCE_CURTAILED', 'GRID_SYNCHRONIZED']) },
    ];
  }

  // Paleontology, Fossils, Specimen & Archaeology
  if (hasAny(['fossil', 'fossils', 'dinosaur', 'excavation', 'specimen', 'artifact', 'archaeology', 'paleontology', 'relic'])) {
    return [
      { name: 'id', logicalType: 'INTEGER', isPrimaryKey: true, fakerGenerator: () => faker.number.int({ min: 1001, max: 9999 }) },
      { name: 'specimen_id', logicalType: 'VARCHAR', fakerGenerator: () => `FOS-${faker.string.alphanumeric(6).toUpperCase()}` },
      { name: 'species_name', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Tyrannosaurus rex', 'Velociraptor mongoliensis', 'Triceratops horridus', 'Brachiosaurus altithorax', 'Stegosaurus stenops', 'Spinosaurus aegyptiacus']) },
      { name: 'geological_period', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Late Cretaceous', 'Early Cretaceous', 'Late Jurassic', 'Middle Triassic']) },
      { name: 'discovery_site', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Hell Creek Formation', 'Morrison Formation', 'Djadokhta Formation', 'Bahariya Oasis', 'Ischigualasto Basin']) },
      { name: 'estimated_age_mya', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: 66.0, max: 231.4, fractionDigits: 1 }).toFixed(1)) },
      { name: 'category', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Theropoda', 'Sauropodomorpha', 'Ornithischia', 'Pterosauria', 'Ankylosauria']) },
      { name: 'status', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['CATALOGED_ARCHIVED', 'MUSEUM_DISPLAY', 'RESEARCH_EXTRACTION', 'PRESERVED_VAULT']) },
    ];
  }

  // Sports, Racing, Tournaments & Athletics
  if (hasAny(['sport', 'match', 'tournament', 'league', 'athlete', 'stadium', 'coach', 'racing', 'lap', 'driver', 'f1', 'cricket', 'football', 'soccer', 'nba', 'tennis', 'olympic', 'championship', 'chess', 'marathon'])) {
    return [
      { name: 'id', logicalType: 'INTEGER', isPrimaryKey: true, fakerGenerator: () => faker.number.int({ min: 1001, max: 9999 }) },
      { name: 'event_code', logicalType: 'VARCHAR', fakerGenerator: () => `SPR-${faker.string.alphanumeric(6).toUpperCase()}` },
      { name: 'competition_name', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Grand Prix Masters', 'Champions Open', 'Premier Invitational', 'World Cup Qualifier', 'Continental Finals']) },
      { name: 'team_or_club', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Apex Racing', 'Metro United', 'Northern Titans', 'Pacific Mariners', 'Royal Strikers', 'Alpine Falcons']) },
      { name: 'venue_city', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['London', 'Monaco', 'Tokyo', 'Melbourne', 'New York', 'Barcelona']) },
      { name: 'score_points', logicalType: 'INTEGER', fakerGenerator: () => faker.number.int({ min: 12, max: 145 }) },
      { name: 'ranking_position', logicalType: 'INTEGER', fakerGenerator: () => faker.number.int({ min: 1, max: 32 }) },
      { name: 'season_year', logicalType: 'INTEGER', fakerGenerator: () => faker.helpers.arrayElement([2024, 2025, 2026]) },
      { name: 'match_status', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['COMPLETED', 'SCHEDULED', 'IN_PROGRESS', 'FINALS']) },
    ];
  }

  // Gaming, Esports, RPG & Interactive Worlds
  if (hasAny(['game', 'quest', 'guild', 'hero', 'weapon', 'armor', 'loot', 'dungeon', 'esport', 'leaderboard', 'skin', 'champion', 'arcade', 'chessboard', 'puzzle'])) {
    return [
      { name: 'id', logicalType: 'INTEGER', isPrimaryKey: true, fakerGenerator: () => faker.number.int({ min: 1001, max: 9999 }) },
      { name: 'player_tag', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['ShadowVex', 'NovaKestrel', 'IronPulse', 'EchoStrider', 'CobaltZen', 'ApexRook']) },
      { name: 'title_or_realm', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Obsidian Citadel', 'Starfall Arena', 'Aether Rift', 'Crimson Keep', 'Skyline Drift']) },
      { name: 'rarity_tier', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Common', 'Rare', 'Epic', 'Legendary', 'Mythic']) },
      { name: 'mmr_rating', logicalType: 'INTEGER', fakerGenerator: () => faker.number.int({ min: 1150, max: 3450 }) },
      { name: 'win_rate_pct', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: 41.0, max: 74.5, fractionDigits: 1 }).toFixed(1)) },
      { name: 'region_server', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['NA-East', 'EU-West', 'AP-Tokyo', 'KR-Seoul', 'SA-Brazil']) },
      { name: 'played_at', logicalType: 'TIMESTAMP', fakerGenerator: () => faker.date.recent({ days: 30 }).toISOString().replace('T', ' ').substring(0, 19) },
    ];
  }

  // Crypto, Web3, DeFi & Digital Ledgers
  if (hasAny(['crypto', 'bitcoin', 'ethereum', 'blockchain', 'wallet', 'staking', 'defi', 'nft', 'airdrop', 'validator', 'swap', 'mempool'])) {
    return [
      { name: 'id', logicalType: 'INTEGER', isPrimaryKey: true, fakerGenerator: () => faker.number.int({ min: 1001, max: 9999 }) },
      { name: 'tx_hash', logicalType: 'VARCHAR', fakerGenerator: () => `0x${faker.string.hexadecimal({ length: 16, casing: 'lower', prefix: '' })}` },
      { name: 'network_chain', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Ethereum Mainnet', 'Solana', 'Arbitrum One', 'Base', 'Polygon PoS']) },
      { name: 'asset_symbol', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['ETH', 'BTC', 'SOL', 'USDC', 'AVAX', 'ARB']) },
      { name: 'amount_value', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: 0.05, max: 14500.0, fractionDigits: 4 }).toFixed(4)) },
      { name: 'gas_fee_usd', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: 0.02, max: 24.5, fractionDigits: 2 }).toFixed(2)) },
      { name: 'confirmation_status', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['FINALIZED', 'CONFIRMED', 'PENDING_BLOCK', 'VERIFIED']) },
      { name: 'block_timestamp', logicalType: 'TIMESTAMP', fakerGenerator: () => faker.date.recent({ days: 20 }).toISOString().replace('T', ' ').substring(0, 19) },
    ];
  }

  // Real Estate, Architecture & Housing
  if (hasAny(['property', 'apartment', 'house', 'condo', 'mortgage', 'lease', 'tenant', 'landlord', 'realtor', 'villa', 'estate', 'building', 'floorplan', 'rent'])) {
    return [
      { name: 'id', logicalType: 'INTEGER', isPrimaryKey: true, fakerGenerator: () => faker.number.int({ min: 1001, max: 9999 }) },
      { name: 'listing_code', logicalType: 'VARCHAR', fakerGenerator: () => `MLS-${faker.string.numeric(6)}` },
      { name: 'street_address', logicalType: 'VARCHAR', fakerGenerator: () => faker.location.streetAddress() },
      { name: 'city', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Austin', 'Seattle', 'Chicago', 'Denver', 'Boston', 'San Diego']) },
      { name: 'property_type', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Single Family', 'Townhouse', 'Penthouse Loft', 'Commercial Retail', 'Duplex']) },
      { name: 'area_sqft', logicalType: 'INTEGER', fakerGenerator: () => faker.number.int({ min: 650, max: 4800 }) },
      { name: 'monthly_rent_usd', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: 1450, max: 8900, fractionDigits: 2 }).toFixed(2)) },
      { name: 'occupancy_status', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['LEASED', 'AVAILABLE', 'UNDER_CONTRACT', 'INSPECTION_PENDING']) },
    ];
  }

  // Hospitality, Hotels & Travel Bookings
  if (hasAny(['hotel', 'resort', 'booking', 'reservation', 'itinerary', 'luggage', 'passport', 'cruise', 'hostel', 'cabin', 'concierge'])) {
    return [
      { name: 'id', logicalType: 'INTEGER', isPrimaryKey: true, fakerGenerator: () => faker.number.int({ min: 1001, max: 9999 }) },
      { name: 'confirmation_code', logicalType: 'VARCHAR', fakerGenerator: () => `RES-${faker.string.alphanumeric(6).toUpperCase()}` },
      { name: 'property_name', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['The Meridian Grand', 'Harborview Suites', 'Alpine Lodge', 'Solstice Boutique', 'Parkside Inn']) },
      { name: 'destination_city', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Kyoto', 'Lisbon', 'Zurich', 'Vancouver', 'Barcelona', 'Montreal']) },
      { name: 'room_tier', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Standard King', 'Deluxe Ocean', 'Executive Suite', 'Penthouse Terrace']) },
      { name: 'nightly_rate_usd', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: 119.0, max: 690.0, fractionDigits: 2 }).toFixed(2)) },
      { name: 'guest_rating', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: 4.1, max: 4.98, fractionDigits: 2 }).toFixed(2)) },
      { name: 'booking_status', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['CONFIRMED', 'CHECKED_IN', 'CHECKED_OUT', 'PENDING_UPGRADE']) },
    ];
  }

  // Fitness, Wellness & Nutrition
  if (hasAny(['workout', 'exercise', 'fitness', 'gym', 'calorie', 'meditation', 'yoga', 'cardio', 'nutrition', 'hydration', 'strava'])) {
    return [
      { name: 'id', logicalType: 'INTEGER', isPrimaryKey: true, fakerGenerator: () => faker.number.int({ min: 1001, max: 9999 }) },
      { name: 'session_code', logicalType: 'VARCHAR', fakerGenerator: () => `FIT-${faker.string.alphanumeric(5).toUpperCase()}` },
      { name: 'activity_type', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Strength Training', 'Tempo Run', 'HIIT Circuit', 'Zone 2 Cycling', 'Mobility Flow', 'Rowing Intervals']) },
      { name: 'duration_minutes', logicalType: 'INTEGER', fakerGenerator: () => faker.number.int({ min: 20, max: 95 }) },
      { name: 'calories_burned', logicalType: 'INTEGER', fakerGenerator: () => faker.number.int({ min: 160, max: 890 }) },
      { name: 'avg_heart_rate_bpm', logicalType: 'INTEGER', fakerGenerator: () => faker.number.int({ min: 105, max: 172 }) },
      { name: 'intensity_zone', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Recovery', 'Aerobic', 'Threshold', 'VO2 Peak']) },
      { name: 'completed_at', logicalType: 'TIMESTAMP', fakerGenerator: () => faker.date.recent({ days: 21 }).toISOString().replace('T', ' ').substring(0, 19) },
    ];
  }

  // Cybersecurity, Incidents & Compliance
  if (hasAny(['vulnerability', 'cve', 'exploit', 'firewall', 'threat', 'malware', 'breach', 'incident', 'certificate', 'intrusion', 'siem', 'phishing'])) {
    return [
      { name: 'id', logicalType: 'INTEGER', isPrimaryKey: true, fakerGenerator: () => faker.number.int({ min: 1001, max: 9999 }) },
      { name: 'incident_id', logicalType: 'VARCHAR', fakerGenerator: () => `SEC-${faker.number.int({ min: 2025, max: 2026 })}-${faker.string.numeric(4)}` },
      { name: 'threat_vector', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Credential Stuffing', 'TLS Certificate Expiry', 'SQL Injection Probe', 'Privilege Escalation', 'Anomalous Egress']) },
      { name: 'severity_level', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['CRITICAL', 'HIGH', 'MEDIUM', 'LOW']) },
      { name: 'cvss_score', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: 3.1, max: 9.8, fractionDigits: 1 }).toFixed(1)) },
      { name: 'affected_service', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['auth-gateway', 'billing-api', 'edge-waf', 'identity-vault', 'checkout-worker']) },
      { name: 'remediation_status', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['MITIGATED', 'PATCH_VERIFIED', 'TRIAGING', 'CONTAINED']) },
      { name: 'detected_at', logicalType: 'TIMESTAMP', fakerGenerator: () => faker.date.recent({ days: 14 }).toISOString().replace('T', ' ').substring(0, 19) },
    ];
  }

  // Books, Libraries, Publishing & Journalism
  if (hasAny(['book', 'novel', 'author', 'publisher', 'isbn', 'chapter', 'magazine', 'article', 'journal', 'manuscript', 'comic', 'manga', 'library', 'newsletter'])) {
    return [
      { name: 'id', logicalType: 'INTEGER', isPrimaryKey: true, fakerGenerator: () => faker.number.int({ min: 1001, max: 9999 }) },
      { name: 'isbn_code', logicalType: 'VARCHAR', fakerGenerator: () => `978-${faker.string.numeric(1)}-${faker.string.numeric(4)}-${faker.string.numeric(4)}-${faker.string.numeric(1)}` },
      { name: 'title', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Glass Meridian', 'The Cartographer’s Ledger', 'Signals in Quiet Water', 'Winter Over Harbor', 'Clockwork Republic', 'Salt & Granite']) },
      { name: 'author_name', logicalType: 'VARCHAR', fakerGenerator: () => `${faker.person.firstName()} ${faker.person.lastName()}` },
      { name: 'genre', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Literary Fiction', 'Systems Engineering', 'Modern History', 'Speculative', 'Investigative Journalism']) },
      { name: 'page_count', logicalType: 'INTEGER', fakerGenerator: () => faker.number.int({ min: 184, max: 640 }) },
      { name: 'reader_rating', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: 3.8, max: 4.95, fractionDigits: 2 }).toFixed(2)) },
      { name: 'published_year', logicalType: 'INTEGER', fakerGenerator: () => faker.number.int({ min: 2016, max: 2026 }) },
    ];
  }

  // Apiary, Pollinators & Honeybees
  if (hasAny(['beehive', 'apiary', 'hive', 'honeybee', 'pollinator'])) {
    return [
      { name: 'id', logicalType: 'INTEGER', isPrimaryKey: true, fakerGenerator: () => faker.number.int({ min: 1001, max: 9999 }) },
      { name: 'hive_code', logicalType: 'VARCHAR', fakerGenerator: () => `HIVE-${faker.string.alphanumeric(5).toUpperCase()}` },
      { name: 'apiary_zone', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Meadow Ridge', 'Clover Valley', 'Orchard North', 'Wildflower Slope']) },
      { name: 'queen_age_months', logicalType: 'INTEGER', fakerGenerator: () => faker.number.int({ min: 3, max: 36 }) },
      { name: 'honey_yield_kg', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: 8.5, max: 42.0, fractionDigits: 1 }).toFixed(1)) },
      { name: 'colony_strength_pct', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: 68.0, max: 98.5, fractionDigits: 1 }).toFixed(1)) },
      { name: 'inspection_status', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['THRIVING', 'NECTAR_FLOW', 'QUEEN_RIGHT', 'WINTER_PREPPED']) },
    ];
  }

  // Marine, Coral Reefs, Aquariums & Oceanography (matched BEFORE SaaS surveys!)
  if (hasAny(['reef', 'coral', 'bleaching', 'aquarium', 'submarine', 'trench', 'sonar', 'dive', 'marine', 'whale', 'oceanic'])) {
    return [
      { name: 'id', logicalType: 'INTEGER', isPrimaryKey: true, fakerGenerator: () => faker.number.int({ min: 1001, max: 9999 }) },
      { name: 'station_code', logicalType: 'VARCHAR', fakerGenerator: () => `MAR-${faker.string.alphanumeric(5).toUpperCase()}` },
      { name: 'marine_zone', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Great Barrier Sector', 'Coral Triangle', 'Monterey Canyon', 'Galapagos Shelf', 'Red Sea Lagoon']) },
      { name: 'depth_meters', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: 12.0, max: 1450.0, fractionDigits: 1 }).toFixed(1)) },
      { name: 'water_temp_c', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: 4.5, max: 29.5, fractionDigits: 1 }).toFixed(1)) },
      { name: 'salinity_psu', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: 33.2, max: 36.8, fractionDigits: 2 }).toFixed(2)) },
      { name: 'ecosystem_status', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['HEALTHY_RECOVERY', 'MONITORING_ACTIVE', 'THERMAL_WATCH', 'NOMINAL_DIVE']) },
    ];
  }

  // Pharma, Vaccines, Cold Chain & Biotech Assays
  if (hasAny(['vaccine', 'cold_chain', 'coldchain', 'pharma', 'biotech', 'assay', 'reagent', 'dosage', 'serum', 'antibody'])) {
    return [
      { name: 'id', logicalType: 'INTEGER', isPrimaryKey: true, fakerGenerator: () => faker.number.int({ min: 1001, max: 9999 }) },
      { name: 'lot_number', logicalType: 'VARCHAR', fakerGenerator: () => `BIO-${faker.string.alphanumeric(6).toUpperCase()}` },
      { name: 'compound_or_protocol', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['mRNA-412 Stabilizer', 'ELISA Titer Assay', 'Thermal Vials Batch', 'Monoclonal Panel-B', 'Cryo Storage Unit']) },
      { name: 'storage_temp_c', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: -78.0, max: 8.0, fractionDigits: 1 }).toFixed(1)) },
      { name: 'purity_pct', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: 94.0, max: 99.9, fractionDigits: 2 }).toFixed(2)) },
      { name: 'dose_count', logicalType: 'INTEGER', fakerGenerator: () => faker.number.int({ min: 120, max: 12000 }) },
      { name: 'qc_status', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['RELEASED_QC', 'COLD_VERIFIED', 'INCUBATION_COMPLETE', 'STERILE_APPROVED']) },
    ];
  }

  // Clinical Emergency & Hospital Triage
  if (hasAny(['triage', 'icu', 'ward', 'ambulance', 'diagnostic', 'clinic', 'hospital'])) {
    return [
      { name: 'id', logicalType: 'INTEGER', isPrimaryKey: true, fakerGenerator: () => faker.number.int({ min: 1001, max: 9999 }) },
      { name: 'case_code', logicalType: 'VARCHAR', fakerGenerator: () => `TRI-${faker.string.numeric(5)}` },
      { name: 'department_unit', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Emergency Triage', 'Cardiology ICU', 'Trauma Bay 2', 'Orthopedic Care', 'Outpatient Diagnostics']) },
      { name: 'acuity_level', logicalType: 'INTEGER', fakerGenerator: () => faker.number.int({ min: 1, max: 5 }) },
      { name: 'wait_time_mins', logicalType: 'INTEGER', fakerGenerator: () => faker.number.int({ min: 4, max: 55 }) },
      { name: 'care_status', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['ADMITTED', 'IN_EXAM', 'STABILIZED', 'DISCHARGED']) },
    ];
  }

  // Customs, Global Trade & Freight Compliance
  if (hasAny(['customs', 'declaration', 'tariff', 'import', 'export', 'brokerage'])) {
    return [
      { name: 'id', logicalType: 'INTEGER', isPrimaryKey: true, fakerGenerator: () => faker.number.int({ min: 1001, max: 9999 }) },
      { name: 'entry_number', logicalType: 'VARCHAR', fakerGenerator: () => `CUS-${faker.string.numeric(7)}` },
      { name: 'hs_code', logicalType: 'VARCHAR', fakerGenerator: () => `${faker.string.numeric(4)}.${faker.string.numeric(2)}.${faker.string.numeric(2)}` },
      { name: 'origin_country', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Germany', 'Japan', 'South Korea', 'Netherlands', 'Canada', 'Vietnam']) },
      { name: 'declared_value_usd', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: 1850.0, max: 145000.0, fractionDigits: 2 }).toFixed(2)) },
      { name: 'duty_amount_usd', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: 95.0, max: 8400.0, fractionDigits: 2 }).toFixed(2)) },
      { name: 'clearance_status', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['CLEARED', 'RELEASED', 'DOCUMENT_REVIEW', 'INSPECTED']) },
    ];
  }

  // AdTech & Performance Marketing
  if (hasAny(['ad_impression', 'impression', 'impressions', 'ctr', 'roas', 'advertiser', 'adtech'])) {
    return [
      { name: 'id', logicalType: 'INTEGER', isPrimaryKey: true, fakerGenerator: () => faker.number.int({ min: 1001, max: 9999 }) },
      { name: 'campaign_code', logicalType: 'VARCHAR', fakerGenerator: () => `CMP-${faker.string.alphanumeric(5).toUpperCase()}` },
      { name: 'ad_channel', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Search Network', 'Connected TV', 'Mobile In-App', 'Programmatic Display', 'Newsletter Sponsor']) },
      { name: 'impressions', logicalType: 'INTEGER', fakerGenerator: () => faker.number.int({ min: 8500, max: 920000 }) },
      { name: 'clicks', logicalType: 'INTEGER', fakerGenerator: () => faker.number.int({ min: 140, max: 28000 }) },
      { name: 'spend_usd', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: 240.0, max: 18500.0, fractionDigits: 2 }).toFixed(2)) },
      { name: 'pacing_status', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['ACTIVE', 'ON_PACING', 'OPTIMIZED', 'COMPLETED']) },
    ];
  }

  // Meteorology, Meteor Showers & Atmospheric Science
  if (hasAny(['weather', 'forecast', 'climate', 'storm', 'hurricane', 'earthquake', 'volcano', 'eruption', 'glacier', 'aurora', 'rainfall', 'wind', 'tide', 'ocean', 'seismic', 'meteor', 'shower'])) {
    return [
      { name: 'id', logicalType: 'INTEGER', isPrimaryKey: true, fakerGenerator: () => faker.number.int({ min: 1001, max: 9999 }) },
      { name: 'station_code', logicalType: 'VARCHAR', fakerGenerator: () => `MET-${faker.string.alphanumeric(5).toUpperCase()}` },
      { name: 'observation_region', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['North Atlantic Basin', 'Cascade Range', 'Reykjanes Ridge', 'Coral Sea', 'Patagonian Icefield', 'Mauna Loa Summit']) },
      { name: 'temperature_c', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: -14.0, max: 36.5, fractionDigits: 1 }).toFixed(1)) },
      { name: 'intensity_index', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: 1.2, max: 8.6, fractionDigits: 2 }).toFixed(2)) },
      { name: 'wind_speed_kmh', logicalType: 'INTEGER', fakerGenerator: () => faker.number.int({ min: 8, max: 145 }) },
      { name: 'condition_state', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['CLEAR_STABLE', 'BAROMETRIC_DROP', 'ADVISORY_ACTIVE', 'ELEVATED_ACTIVITY']) },
      { name: 'observed_at', logicalType: 'TIMESTAMP', fakerGenerator: () => faker.date.recent({ days: 14 }).toISOString().replace('T', ' ').substring(0, 19) },
    ];
  }

  // Space, Astronomy, Astrophysics & Satellites
  if (hasAny(['planet', 'exoplanet', 'galaxy', 'nebula', 'asteroid', 'comet', 'rocket', 'satellite', 'orbit', 'telescope', 'astronaut', 'lunar', 'martian', 'spacecraft', 'launch'])) {
    return [
      { name: 'id', logicalType: 'INTEGER', isPrimaryKey: true, fakerGenerator: () => faker.number.int({ min: 1001, max: 9999 }) },
      { name: 'catalog_designation', logicalType: 'VARCHAR', fakerGenerator: () => `${faker.helpers.arrayElement(['KEP', 'JWST', 'TESS', 'SAT', 'ORB'])}-${faker.string.numeric(4)}` },
      { name: 'object_name', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Kepler-442b', 'Vela Pulsar-B', 'Sentinel-6A', 'Artemis Relay-II', 'Cygnus X-1', 'Orion Nebular Core']) },
      { name: 'classification', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Super-Earth Exoplanet', 'Low Earth Orbit', 'Geostationary Relay', 'Spiral Galaxy', 'Deep Space Probe']) },
      { name: 'distance_value', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: 410.0, max: 18500.0, fractionDigits: 2 }).toFixed(2)) },
      { name: 'signal_strength_db', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: -118.0, max: -62.0, fractionDigits: 1 }).toFixed(1)) },
      { name: 'mission_phase', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['NOMINAL_ORBIT', 'CALIBRATING', 'TELEMETRY_LOCK', 'ACTIVE_SURVEY']) },
    ];
  }

  // Horology & Mechanical Systems
  if (hasAny(['clockwork', 'gear', 'horology', 'turbine_blade', 'pendulum', 'escapement'])) {
    return [
      { name: 'id', logicalType: 'INTEGER', isPrimaryKey: true, fakerGenerator: () => faker.number.int({ min: 1001, max: 9999 }) },
      { name: 'part_code', logicalType: 'VARCHAR', fakerGenerator: () => `MEC-${faker.string.alphanumeric(5).toUpperCase()}` },
      { name: 'component_name', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Brass Helical Pinion', 'Tourbillon Balance Wheel', 'Planetary Gear Ring', 'Stainless Mainspring', 'Precision Ratchet Pawl']) },
      { name: 'tooth_count', logicalType: 'INTEGER', fakerGenerator: () => faker.number.int({ min: 12, max: 96 }) },
      { name: 'tolerance_mm', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: 0.01, max: 0.12, fractionDigits: 3 }).toFixed(3)) },
      { name: 'rpm_rating', logicalType: 'INTEGER', fakerGenerator: () => faker.number.int({ min: 60, max: 3600 }) },
      { name: 'material_alloy', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Hardened Steel', 'Naval Brass', 'Titanium Grade 5', 'Phosphor Bronze']) },
    ];
  }

  // Arts, Studios, Origami, Calligraphy, Ceramics & Tattoo Craft
  if (hasAny(['tattoo', 'origami', 'calligraphy', 'ceramic', 'kiln', 'pottery', 'painting', 'sculpture', 'museum', 'gallery', 'exhibit', 'photography', 'camera', 'vinyl'])) {
    return [
      { name: 'id', logicalType: 'INTEGER', isPrimaryKey: true, fakerGenerator: () => faker.number.int({ min: 1001, max: 9999 }) },
      { name: 'work_code', logicalType: 'VARCHAR', fakerGenerator: () => `ART-${faker.string.alphanumeric(5).toUpperCase()}` },
      { name: 'piece_title', logicalType: 'VARCHAR', fakerGenerator: () => `${label} ${faker.helpers.arrayElement(['Monograph', 'Kintsugi Study', 'Folio Edition', 'Studio Proof', 'Curated Piece', 'Seasonal Motif'])}` },
      { name: 'medium_style', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Sumi Ink Wash', 'Stoneware Glaze', 'Washi Fold', 'Fine Linework', 'Analog Mastering']) },
      { name: 'studio_city', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Kyoto', 'Berlin', 'Portland', 'Antwerp', 'Copenhagen', 'Melbourne']) },
      { name: 'session_hours', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: 1.5, max: 14.0, fractionDigits: 1 }).toFixed(1)) },
      { name: 'appraisal_usd', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: 85.0, max: 1850.0, fractionDigits: 2 }).toFixed(2)) },
    ];
  }

  // History, Fantasy, Tabletop, Attractions & Mythology
  if (hasAny(['alchemy', 'potion', 'medieval', 'siege', 'carnival', 'ride', 'attraction', 'tarot', 'myth', 'folklore'])) {
    return [
      { name: 'id', logicalType: 'INTEGER', isPrimaryKey: true, fakerGenerator: () => faker.number.int({ min: 1001, max: 9999 }) },
      { name: 'entry_code', logicalType: 'VARCHAR', fakerGenerator: () => `ARC-${faker.string.alphanumeric(5).toUpperCase()}` },
      { name: 'entry_name', logicalType: 'VARCHAR', fakerGenerator: () => `${label} ${faker.helpers.arrayElement(['Chronicle', 'Solstice', 'Bastion', 'Elixir', 'Pavilion', 'Arcana'])}` },
      { name: 'origin_era', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Late Antiquity', 'High Middle Ages', 'Renaissance', 'Golden Arcade', 'Celestial Folio']) },
      { name: 'intensity_rating', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: 4.5, max: 9.9, fractionDigits: 1 }).toFixed(1)) },
      { name: 'rarity_class', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Common', 'Uncommon', 'Rare', 'Historic Reserve']) },
      { name: 'status', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['CATALOGED', 'ACTIVE', 'FEATURED', 'PRESERVED']) },
    ];
  }

  // Fashion, Footwear, Action Gear & Physical Goods
  if (hasAny(['sneaker', 'shoe', 'skateboard', 'apparel', 'garment', 'watch', 'jewelry', 'perfume', 'cosmetic', 'wardrobe', 'guitar', 'bicycle', 'antique'])) {
    return [
      { name: 'id', logicalType: 'INTEGER', isPrimaryKey: true, fakerGenerator: () => faker.number.int({ min: 1001, max: 9999 }) },
      { name: 'sku_code', logicalType: 'VARCHAR', fakerGenerator: () => `${clean.slice(0, 3).toUpperCase()}-${faker.string.numeric(5)}` },
      { name: `${clean}_title`, logicalType: 'VARCHAR', fakerGenerator: () => `${label} ${faker.helpers.arrayElement(['Heritage Edition', 'Pro Series', 'Limited Drop', 'Studio Edition', 'Carbon Spec'])}` },
      { name: 'brand_studio', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Portland Lab', 'Tokyo Works', 'Milan Atelier', 'Copenhagen Craft', 'Vanguard Co.']) },
      { name: 'edition_grade', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Archival Mint', 'Limited Drop', 'Collector Grade', 'Core Line']) },
      { name: 'unit_price_usd', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: 48.0, max: 940.0, fractionDigits: 2 }).toFixed(2)) },
      { name: 'stock_units', logicalType: 'INTEGER', fakerGenerator: () => faker.number.int({ min: 3, max: 240 }) },
      { name: 'release_year', logicalType: 'INTEGER', fakerGenerator: () => faker.helpers.arrayElement([2023, 2024, 2025, 2026]) },
    ];
  }

  // SaaS, Subscriptions, Tickets, Support, Surveys & Webhooks
  if (hasAny(['subscription', 'tenant', 'workspace', 'ticket', 'feedback', 'survey', 'campaign', 'funnel', 'cohort', 'churn', 'webhook', 'changelog', 'roadmap'])) {
    return [
      { name: 'id', logicalType: 'INTEGER', isPrimaryKey: true, fakerGenerator: () => faker.number.int({ min: 1001, max: 9999 }) },
      { name: 'record_key', logicalType: 'VARCHAR', fakerGenerator: () => `${clean.slice(0, 3).toUpperCase()}-${faker.string.alphanumeric(6).toUpperCase()}` },
      { name: 'account_name', logicalType: 'VARCHAR', fakerGenerator: () => faker.company.name() },
      { name: 'plan_tier', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Starter', 'Growth', 'Business', 'Enterprise']) },
      { name: 'mrr_usd', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: 29.0, max: 2490.0, fractionDigits: 2 }).toFixed(2)) },
      { name: 'priority_level', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['P1-Urgent', 'P2-High', 'P3-Normal', 'P4-Low']) },
      { name: 'lifecycle_status', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['ACTIVE', 'TRIALING', 'RESOLVED', 'IN_REVIEW']) },
      { name: 'updated_at', logicalType: 'TIMESTAMP', fakerGenerator: () => faker.date.recent({ days: 30 }).toISOString().replace('T', ' ').substring(0, 19) },
    ];
  }

  // Biology & Medical
  if (hasAny(['organ', 'cell', 'tissue', 'specimen', 'heart', 'lung', 'brain', 'blood', 'cardio', 'neural', 'gene', 'dna', 'protein'])) {
    return [
      { name: 'id', logicalType: 'INTEGER', isPrimaryKey: true, fakerGenerator: () => faker.number.int({ min: 1001, max: 9999 }) },
      { name: `${clean}_id`, logicalType: 'VARCHAR', fakerGenerator: () => `BIO-${faker.string.alphanumeric(6).toUpperCase()}` },
      { name: `${clean}_name`, logicalType: 'VARCHAR', fakerGenerator: () => `${label} ${faker.helpers.arrayElement(['Tissue Section', 'Biopsy Sample', 'Cell Line', 'Vascular Cluster', 'Myocardial Complex', 'Neural Synapse'])}` },
      { name: 'biomarker_level', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: 12.0, max: 98.5, fractionDigits: 1 }).toFixed(1)) },
      { name: 'cell_viability_pct', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: 88.0, max: 99.8, fractionDigits: 1 }).toFixed(1)) },
      { name: 'health_status', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['VIABLE_ACTIVE', 'CRYOPRESERVED', 'INCUBATION_STAGE', 'NORMAL_HOMEOSTASIS']) },
      { name: 'recorded_at', logicalType: 'TIMESTAMP', fakerGenerator: () => faker.date.recent().toISOString().replace('T', ' ').substring(0, 19) },
    ];
  }

  // Financial & Economics
  if (hasAny(['finance', 'money', 'cost', 'fee', 'charge', 'price', 'profit', 'tax', 'fund', 'revenue', 'expense', 'budget', 'salary', 'invoice'])) {
    return [
      { name: 'id', logicalType: 'INTEGER', isPrimaryKey: true, fakerGenerator: () => faker.number.int({ min: 1001, max: 9999 }) },
      { name: `${clean}_id`, logicalType: 'VARCHAR', fakerGenerator: () => `TX-${faker.string.alphanumeric(8).toUpperCase()}` },
      { name: 'amount_usd', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: 100.0, max: 85000.0, fractionDigits: 2 }).toFixed(2)) },
      { name: 'currency', logicalType: 'VARCHAR', fakerGenerator: () => 'USD' },
      { name: 'fiscal_period', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['2025-Q1', '2025-Q2', '2025-Q3', '2025-Q4', '2026-Q1']) },
      { name: 'payment_status', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['SETTLED', 'PENDING_CLEARANCE', 'RECONCILED', 'AUDITED']) },
      { name: 'settled_at', logicalType: 'TIMESTAMP', fakerGenerator: () => faker.date.recent().toISOString().replace('T', ' ').substring(0, 19) },
    ];
  }

  // Education & Academic
  if (hasAny(['student', 'course', 'exam', 'grade', 'university', 'college', 'professor', 'school', 'scholarship', 'class', 'lecture', 'subject', 'curriculum', 'thesis'])) {
    return [
      { name: 'id', logicalType: 'INTEGER', isPrimaryKey: true, fakerGenerator: () => faker.number.int({ min: 1001, max: 9999 }) },
      { name: `${clean}_id`, logicalType: 'VARCHAR', fakerGenerator: () => `EDU-${faker.string.alphanumeric(6).toUpperCase()}` },
      { name: 'course_title', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Advanced Algorithms', 'Quantum Mechanics II', 'Organic Chemistry Lab', 'Distributed Systems', 'Macroeconomics']) },
      { name: 'credits_count', logicalType: 'INTEGER', fakerGenerator: () => faker.helpers.arrayElement([3, 4, 5]) },
      { name: 'gpa_score', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: 2.8, max: 4.0, fractionDigits: 2 }).toFixed(2)) },
      { name: 'academic_standing', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['HONORS_LIST', 'GOOD_STANDING', 'PROBATION', 'DEANS_LIST']) },
      { name: 'enrolled_at', logicalType: 'TIMESTAMP', fakerGenerator: () => faker.date.recent({ days: 120 }).toISOString().replace('T', ' ').substring(0, 19) },
    ];
  }

  // Zoology & Wildlife
  if (hasAny(['animal', 'species', 'fauna', 'wildlife', 'bird', 'fish', 'mammal', 'reptile', 'pet', 'dog', 'cat', 'insect', 'safari', 'habitat', 'zoo'])) {
    return [
      { name: 'id', logicalType: 'INTEGER', isPrimaryKey: true, fakerGenerator: () => faker.number.int({ min: 1001, max: 9999 }) },
      { name: 'species_id', logicalType: 'VARCHAR', fakerGenerator: () => `SPEC-${faker.string.alphanumeric(6).toUpperCase()}` },
      { name: 'common_name', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Bengal Tiger', 'Snow Leopard', 'Blue Whale', 'Peregrine Falcon', 'Giant Panda', 'Sea Otter', 'Golden Eagle']) },
      { name: 'scientific_taxonomy', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Panthera tigris tigris', 'Panthera uncia', 'Balaenoptera musculus', 'Falco peregrinus', 'Ailuropoda melanoleuca']) },
      { name: 'population_estimate', logicalType: 'INTEGER', fakerGenerator: () => faker.number.int({ min: 250, max: 45000 }) },
      { name: 'conservation_status', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['CRITICALLY_ENDANGERED', 'ENDANGERED', 'VULNERABLE', 'NEAR_THREATENED', 'LEAST_CONCERN']) },
      { name: 'biome_habitat', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Alpine Tundra', 'Boreal Forest', 'Tropical Rainforest', 'Coral Reef', 'Savanna Grassland']) },
    ];
  }

  // Botany, Mycology & Forestry
  if (hasAny(['plant', 'tree', 'flower', 'leaf', 'botanical', 'flora', 'forest', 'timber', 'seed', 'herb', 'botany', 'orchid', 'cactus', 'bonsai', 'mushroom', 'foraging', 'mycology'])) {
    return [
      { name: 'id', logicalType: 'INTEGER', isPrimaryKey: true, fakerGenerator: () => faker.number.int({ min: 1001, max: 9999 }) },
      { name: 'botanical_id', logicalType: 'VARCHAR', fakerGenerator: () => `BOT-${faker.string.alphanumeric(6).toUpperCase()}` },
      { name: 'common_name', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Coast Redwood', 'Japanese Maple Bonsai', 'Chanterelle Cluster', 'Bristlecone Pine', 'White Pine', 'Morel Mycelium']) },
      { name: 'growth_rate_cm_yr', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: 15.0, max: 120.0, fractionDigits: 1 }).toFixed(1)) },
      { name: 'soil_ph_requirement', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: 5.5, max: 7.2, fractionDigits: 1 }).toFixed(1)) },
      { name: 'foliage_type', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Evergreen Conifer', 'Deciduous Broadleaf', 'Saprotrophic Mycelium', 'Perennial Specimen']) },
      { name: 'native_region', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Pacific Northwest', 'Kyoto Uplands', 'East Asian Temperate', 'Himalayan Subalpine']) },
    ];
  }

  // Culinary, Artisan Fermentation & Dining
  if (hasAny(['recipe', 'ingredient', 'dish', 'meal', 'chef', 'cuisine', 'restaurant', 'food', 'bakery', 'kitchen', 'flavor', 'diet', 'pastry', 'noodle', 'sushi', 'platter', 'ramen', 'sourdough', 'ferment', 'starter'])) {
    return [
      { name: 'id', logicalType: 'INTEGER', isPrimaryKey: true, fakerGenerator: () => faker.number.int({ min: 1001, max: 9999 }) },
      { name: `${clean}_id`, logicalType: 'VARCHAR', fakerGenerator: () => `REC-${faker.string.alphanumeric(6).toUpperCase()}` },
      { name: 'dish_name', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Otoro Nigiri Platter', 'Country Levain Boule', 'Truffle Tagliolini', 'Tonkotsu Ramen', 'Dry-Aged Ribeye', 'Miso Glazed Black Cod']) },
      { name: 'cuisine_type', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Japanese Kaiseki', 'Artisan Viennoiserie', 'Italian Fine Dining', 'French Contemporary', 'Nordic Fermentation']) },
      { name: 'calories_kcal', logicalType: 'INTEGER', fakerGenerator: () => faker.number.int({ min: 280, max: 950 }) },
      { name: 'preparation_time_mins', logicalType: 'INTEGER', fakerGenerator: () => faker.number.int({ min: 15, max: 90 }) },
      { name: 'price_usd', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: 18.0, max: 95.0, fractionDigits: 2 }).toFixed(2)) },
    ];
  }

  // Music, Cinema & Audio
  if (hasAny(['music', 'song', 'album', 'track', 'artist', 'band', 'movie', 'film', 'cinema', 'video', 'podcast', 'theater', 'concert', 'festival', 'playlist'])) {
    return [
      { name: 'id', logicalType: 'INTEGER', isPrimaryKey: true, fakerGenerator: () => faker.number.int({ min: 1001, max: 9999 }) },
      { name: `${clean}_id`, logicalType: 'VARCHAR', fakerGenerator: () => `MED-${faker.string.alphanumeric(8).toUpperCase()}` },
      { name: 'title', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Nocturne in C Minor', 'Solaris Horizons', 'Subterranean Echoes', 'The Velvet Paradox', 'Chasing Neon Ghosts', 'Symphony of Iron']) },
      { name: 'genre', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Cyberpunk Ambient', 'Neo-Classical', 'Progressive Electronic', 'Orchestral Score', 'Post-Rock Instrumental']) },
      { name: 'duration_seconds', logicalType: 'INTEGER', fakerGenerator: () => faker.number.int({ min: 180, max: 480 }) },
      { name: 'stream_count', logicalType: 'INTEGER', fakerGenerator: () => faker.number.int({ min: 50000, max: 4800000 }) },
      { name: 'release_year', logicalType: 'INTEGER', fakerGenerator: () => faker.helpers.arrayElement([2023, 2024, 2025, 2026]) },
    ];
  }

  // Aviation, Rail & Maritime Transit
  if (hasAny(['flight', 'airline', 'airport', 'plane', 'aircraft', 'pilot', 'cargo', 'rail', 'train', 'vessel', 'transit', 'ferry', 'subway'])) {
    return [
      { name: 'id', logicalType: 'INTEGER', isPrimaryKey: true, fakerGenerator: () => faker.number.int({ min: 1001, max: 9999 }) },
      { name: 'carrier_code', logicalType: 'VARCHAR', fakerGenerator: () => `${faker.string.alpha({ length: 2, casing: 'upper' })}-${faker.number.int({ min: 100, max: 999 })}` },
      { name: 'origin_station', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['JFK Terminal 4', 'LHR Heathrow T5', 'HND Tokyo Haneda', 'DXB Dubai Gate 22', 'SIN Singapore Changi', 'FRA Frankfurt Hub']) },
      { name: 'destination_station', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['SFO San Francisco Gate B', 'CDG Paris Charles de Gaulle', 'SYD Sydney Kingsford', 'ZRH Zurich Kloten']) },
      { name: 'cruising_speed_kmh', logicalType: 'INTEGER', fakerGenerator: () => faker.number.int({ min: 450, max: 920 }) },
      { name: 'occupancy_pct', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: 72.0, max: 99.5, fractionDigits: 1 }).toFixed(1)) },
      { name: 'transit_status', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['EN_ROUTE_ON_TIME', 'GATE_DEPARTED', 'APPROACHING_RUNWAY', 'LANDED_TAXIING']) },
    ];
  }

  // Legal & Governance
  if (hasAny(['legal', 'law', 'contract', 'court', 'statute', 'judge', 'verdict', 'attorney', 'clause', 'patent', 'license', 'treaty'])) {
    return [
      { name: 'id', logicalType: 'INTEGER', isPrimaryKey: true, fakerGenerator: () => faker.number.int({ min: 1001, max: 9999 }) },
      { name: 'docket_id', logicalType: 'VARCHAR', fakerGenerator: () => `CASE-${faker.number.int({ min: 2024, max: 2026 })}-${faker.string.numeric(5)}` },
      { name: 'jurisdiction_court', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['U.S. Court of Appeals 2nd Cir.', 'High Court of Justice Chancery Div.', 'Delaware Court of Chancery', 'Federal Circuit IP Chamber']) },
      { name: 'matter_type', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Intellectual Property Patent', 'Securities Class Action', 'Cross-Border Merger Antitrust', 'Commercial Breach of Contract']) },
      { name: 'compliance_state', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['PLEADINGS_CONCLUDED', 'DISCOVERY_IN_PROGRESS', 'SUMMARY_JUDGMENT_PENDING', 'DECREE_ENTERED']) },
      { name: 'filing_date', logicalType: 'TIMESTAMP', fakerGenerator: () => faker.date.past({ years: 1 }).toISOString().replace('T', ' ').substring(0, 10) },
    ];
  }

  // Cloud, DevOps & Distributed Systems
  if (hasAny(['server', 'cluster', 'container', 'node', 'pod', 'cloud', 'pipeline', 'deployment', 'endpoint', 'gateway', 'microservice', 'queue', 'cache'])) {
    return [
      { name: 'id', logicalType: 'INTEGER', isPrimaryKey: true, fakerGenerator: () => faker.number.int({ min: 1001, max: 9999 }) },
      { name: 'service_id', logicalType: 'VARCHAR', fakerGenerator: () => `SVC-${faker.string.alphanumeric(8).toLowerCase()}` },
      { name: 'instance_type', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['c7g.4xlarge', 'm6i.2xlarge', 'r6g.xlarge', 'g5.8xlarge-gpu', 't4g.nano']) },
      { name: 'cpu_utilization_pct', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: 14.5, max: 88.2, fractionDigits: 1 }).toFixed(1)) },
      { name: 'memory_usage_mb', logicalType: 'INTEGER', fakerGenerator: () => faker.number.int({ min: 1024, max: 32768 }) },
      { name: 'latency_p99_ms', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: 4.2, max: 48.0, fractionDigits: 1 }).toFixed(1)) },
      { name: 'health_status', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['HEALTHY_STABLE', 'AUTO_SCALING_UP', 'DEGRADED_FAILOVER', 'REPLICA_SYNCHRONIZED']) },
    ];
  }

  // Obstetrics, Pregnancy & Maternal Care
  if (hasAny(['pregnancy', 'prenatal', 'maternity', 'obstetric', 'obstetrics', 'trimester', 'fetal', 'postpartum', 'birth', 'midwife', 'ultrasound', 'gestation', 'lactation', 'nicu'])) {
    return [
      { name: 'id', logicalType: 'INTEGER', isPrimaryKey: true, fakerGenerator: () => faker.number.int({ min: 1001, max: 9999 }) },
      { name: 'patient_ref', logicalType: 'VARCHAR', fakerGenerator: () => `OB-${faker.string.numeric(6)}` },
      { name: 'gestational_week', logicalType: 'INTEGER', fakerGenerator: () => faker.number.int({ min: 6, max: 40 }) },
      { name: 'trimester', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['First Trimester', 'Second Trimester', 'Third Trimester']) },
      { name: 'risk_category', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Low Risk', 'Routine Monitoring', 'Gestational Follow-up', 'High Priority']) },
      { name: 'fetal_heart_rate_bpm', logicalType: 'INTEGER', fakerGenerator: () => faker.number.int({ min: 118, max: 162 }) },
      { name: 'blood_pressure_mmhg', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['112/72', '118/76', '124/78', '108/68', '128/82']) },
      { name: 'checkup_status', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['SCHEDULED', 'VITALS_NORMAL', 'ULTRASOUND_DONE', 'FOLLOW_UP_BOOKED']) },
      { name: 'estimated_due_date', logicalType: 'DATE', fakerGenerator: () => faker.date.soon({ days: 180 }).toISOString().substring(0, 10) },
    ];
  }

  // Dental, Vision, Sleep, Therapy & Pharmacy Care
  if (hasAny(['dentist', 'dental', 'orthodont', 'optometry', 'vision', 'eyewear', 'therapy', 'counseling', 'sleep', 'apnea', 'insomnia', 'allergy', 'pharmacy', 'prescription', 'blood_donor', 'immunization'])) {
    return [
      { name: 'id', logicalType: 'INTEGER', isPrimaryKey: true, fakerGenerator: () => faker.number.int({ min: 1001, max: 9999 }) },
      { name: 'case_ref', logicalType: 'VARCHAR', fakerGenerator: () => `CARE-${faker.string.alphanumeric(5).toUpperCase()}` },
      { name: 'care_specialty', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Preventive Checkup', 'Diagnostic Screening', 'Sleep & Airway Study', 'Vision Assessment', 'Outpatient Care']) },
      { name: 'clinician_name', logicalType: 'VARCHAR', fakerGenerator: () => `Dr. ${`${faker.person.firstName()} ${faker.person.lastName()}`}` },
      { name: 'severity_or_grade', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Mild', 'Moderate', 'Normal Baseline', 'Managed']) },
      { name: 'follow_up_days', logicalType: 'INTEGER', fakerGenerator: () => faker.number.int({ min: 7, max: 180 }) },
      { name: 'visit_status', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['COMPLETED', 'SCHEDULED', 'MONITORING', 'PRESCRIPTION_ISSUED']) },
      { name: 'visit_date', logicalType: 'DATE', fakerGenerator: () => faker.date.recent({ days: 60 }).toISOString().substring(0, 10) },
    ];
  }

  // Weddings, Celebrations & Ceremonies
  if (hasAny(['wedding', 'marriage', 'bride', 'groom', 'anniversary', 'honeymoon', 'banquet', 'catering', 'bridal', 'engagement'])) {
    return [
      { name: 'id', logicalType: 'INTEGER', isPrimaryKey: true, fakerGenerator: () => faker.number.int({ min: 1001, max: 9999 }) },
      { name: 'event_code', logicalType: 'VARCHAR', fakerGenerator: () => `WED-${faker.string.alphanumeric(5).toUpperCase()}` },
      { name: 'venue_name', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Conservatory Gardens', 'Lakeview Pavilion', 'Old Stone Estate', 'Botanical Hall', 'Harbor Terrace']) },
      { name: 'city', logicalType: 'VARCHAR', fakerGenerator: () => faker.location.city() },
      { name: 'guest_count', logicalType: 'INTEGER', fakerGenerator: () => faker.number.int({ min: 40, max: 280 }) },
      { name: 'budget_usd', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: 6500, max: 68000, fractionDigits: 2 }).toFixed(2)) },
      { name: 'planning_stage', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['VENUE_LOCKED', 'CATERING_FINALIZED', 'RSVP_OPEN', 'CONFIRMED']) },
      { name: 'event_date', logicalType: 'DATE', fakerGenerator: () => faker.date.soon({ days: 240 }).toISOString().substring(0, 10) },
    ];
  }

  // Civic, Immigration, Voting, Permits & Tax Compliance
  if (hasAny(['visa', 'immigration', 'citizenship', 'asylum', 'election', 'ballot', 'voter', 'precinct', 'referendum', 'tax', 'audit', 'irs', 'filing', 'permit', 'zoning'])) {
    return [
      { name: 'id', logicalType: 'INTEGER', isPrimaryKey: true, fakerGenerator: () => faker.number.int({ min: 1001, max: 9999 }) },
      { name: 'docket_ref', logicalType: 'VARCHAR', fakerGenerator: () => `CIV-${faker.string.numeric(7)}` },
      { name: 'jurisdiction', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Federal District 4', 'Metro Civic Office', 'State Registry Dept', 'Regional Consulate', 'Municipal Clerk']) },
      { name: 'classification', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Standard Filing', 'Priority Review', 'Annual Return', 'Renewal Application', 'General Ballot']) },
      { name: 'assessed_amount_usd', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: 35, max: 4800, fractionDigits: 2 }).toFixed(2)) },
      { name: 'processing_stage', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['SUBMITTED', 'VERIFIED', 'IN_REVIEW', 'APPROVED']) },
      { name: 'submitted_date', logicalType: 'DATE', fakerGenerator: () => faker.date.recent({ days: 90 }).toISOString().substring(0, 10) },
    ];
  }

  // Insurance, Underwriting & Policies
  if (hasAny(['insurance', 'policyholder', 'deductible', 'premium', 'underwriting', 'actuarial', 'coverage', 'beneficiary'])) {
    return [
      { name: 'id', logicalType: 'INTEGER', isPrimaryKey: true, fakerGenerator: () => faker.number.int({ min: 1001, max: 9999 }) },
      { name: 'policy_number', logicalType: 'VARCHAR', fakerGenerator: () => `POL-${faker.string.alphanumeric(7).toUpperCase()}` },
      { name: 'coverage_line', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Comprehensive Health', 'Commercial Liability', 'Auto Protection', 'Homeowners Plus', 'Term Life']) },
      { name: 'annual_premium_usd', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: 480, max: 4200, fractionDigits: 2 }).toFixed(2)) },
      { name: 'deductible_usd', logicalType: 'INTEGER', fakerGenerator: () => faker.helpers.arrayElement([250, 500, 1000, 1500, 2500]) },
      { name: 'policy_status', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['ACTIVE', 'BOUND', 'RENEWAL_DUE', 'UNDER_REVIEW']) },
      { name: 'effective_date', logicalType: 'DATE', fakerGenerator: () => faker.date.recent({ days: 180 }).toISOString().substring(0, 10) },
    ];
  }

  // Charity, Donations, Nonprofits & Volunteering
  if (hasAny(['charity', 'donor', 'fundraiser', 'nonprofit', 'philanthropy', 'volunteer', 'shelter', 'relief'])) {
    return [
      { name: 'id', logicalType: 'INTEGER', isPrimaryKey: true, fakerGenerator: () => faker.number.int({ min: 1001, max: 9999 }) },
      { name: 'campaign_code', logicalType: 'VARCHAR', fakerGenerator: () => `GIV-${faker.string.alphanumeric(5).toUpperCase()}` },
      { name: 'program_area', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Community Food Bank', 'Youth STEM Fund', 'Disaster Relief', 'Clean Water Grant', 'Public Literacy']) },
      { name: 'donor_tier', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Monthly Supporter', 'Patron', 'Foundation Grant', 'Community Gift']) },
      { name: 'pledge_usd', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: 25, max: 2500, fractionDigits: 2 }).toFixed(2)) },
      { name: 'disbursement_status', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['DISBURSED', 'MATCHED', 'RECEIVED', 'COMMITTED']) },
      { name: 'recorded_date', logicalType: 'DATE', fakerGenerator: () => faker.date.recent({ days: 60 }).toISOString().substring(0, 10) },
    ];
  }

  // Automotive, Traffic, Parking & Rentals
  if (hasAny(['traffic', 'accident', 'collision', 'parking', 'toll', 'car_rental', 'odometer', 'garage', 'ev_charger', 'charging'])) {
    return [
      { name: 'id', logicalType: 'INTEGER', isPrimaryKey: true, fakerGenerator: () => faker.number.int({ min: 1001, max: 9999 }) },
      { name: 'unit_code', logicalType: 'VARCHAR', fakerGenerator: () => `AUTO-${faker.string.alphanumeric(5).toUpperCase()}` },
      { name: 'corridor_zone', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['I-95 Northbound', 'Downtown Sector B', 'Airport Garage T2', 'Ring Road East', 'Metro Toll Plaza']) },
      { name: 'vehicle_class', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Compact EV', 'Hybrid Sedan', 'Crossover SUV', 'Commercial Van']) },
      { name: 'rate_or_metric', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: 12.5, max: 148.0, fractionDigits: 2 }).toFixed(2)) },
      { name: 'status', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['ACTIVE', 'CLEARED', 'IN_USE', 'AVAILABLE']) },
      { name: 'logged_at', logicalType: 'TIMESTAMP', fakerGenerator: () => faker.date.recent({ days: 14 }).toISOString().replace('T', ' ').substring(0, 19) },
    ];
  }

  // Veterinary, Grooming, Salon & Local Services
  if (hasAny(['veterinary', 'vet', 'grooming', 'salon', 'haircut', 'barber', 'spa', 'laundry', 'plumbing', 'hvac', 'repair', 'tailor'])) {
    return [
      { name: 'id', logicalType: 'INTEGER', isPrimaryKey: true, fakerGenerator: () => faker.number.int({ min: 1001, max: 9999 }) },
      { name: 'ticket_code', logicalType: 'VARCHAR', fakerGenerator: () => `SRV-${faker.string.alphanumeric(5).toUpperCase()}` },
      { name: 'service_type', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Wellness Exam', 'Full Diagnostic', 'Standard Session', 'Priority Dispatch', 'Follow-Up Tune']) },
      { name: 'specialist_name', logicalType: 'VARCHAR', fakerGenerator: () => `${faker.person.firstName()} ${faker.person.lastName()}` },
      { name: 'duration_mins', logicalType: 'INTEGER', fakerGenerator: () => faker.number.int({ min: 25, max: 120 }) },
      { name: 'fee_usd', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: 35, max: 240, fractionDigits: 2 }).toFixed(2)) },
      { name: 'service_status', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['COMPLETED', 'CONFIRMED', 'IN_PROGRESS', 'CHECKED_IN']) },
      { name: 'scheduled_at', logicalType: 'TIMESTAMP', fakerGenerator: () => faker.date.recent({ days: 21 }).toISOString().replace('T', ' ').substring(0, 19) },
    ];
  }

  // Chai Tapri, Street Food, Sweet Shops, Mess & Catering
  if (hasAny(['chai', 'tapri', 'streetfood', 'biryani', 'sweet', 'mithai', 'diwali', 'catering', 'hostel', 'mess', 'tiffin', 'dhaba', 'bakery', 'sourdough', 'snack', 'foodtruck'])) {
    return [
      { name: 'id', logicalType: 'INTEGER', isPrimaryKey: true, fakerGenerator: () => faker.number.int({ min: 101, max: 9999 }) },
      { name: 'item_name', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Masala Chai', 'Cutting Chai', 'Bun Maska', 'Kaju Katli Box', 'Hyderabadi Biryani', 'Samosa Plate', 'Paneer Roll', 'Sourdough Loaf', 'Cold Coffee', 'Filter Coffee']) },
      { name: 'category', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Hot Beverage', 'Street Snack', 'Sweet Box', 'Main Dish', 'Combo Meal', 'Bakery']) },
      { name: 'customer_name', logicalType: 'VARCHAR', fakerGenerator: () => `${faker.person.firstName()} ${faker.person.lastName()}` },
      { name: 'quantity', logicalType: 'INTEGER', fakerGenerator: () => faker.number.int({ min: 1, max: 12 }) },
      { name: 'unit_price', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: 15, max: 450, fractionDigits: 2 }).toFixed(2)) },
      { name: 'total_amount', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: 20, max: 1800, fractionDigits: 2 }).toFixed(2)) },
      { name: 'payment_mode', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['UPI', 'Cash', 'Card', 'Tab / Credit']) },
      { name: 'ordered_at', logicalType: 'TIMESTAMP', fakerGenerator: () => faker.date.recent({ days: 21 }).toISOString().replace('T', ' ').substring(0, 19) },
    ];
  }

  // Civic Issues, Potholes, Monsoon Drainage & Municipal Telemetry
  if (hasAny(['pothole', 'complaint', 'grievance', 'drainage', 'monsoon', 'sewer', 'waterlog', 'streetlight', 'garbage', 'civic', 'municipal', 'ward'])) {
    return [
      { name: 'id', logicalType: 'INTEGER', isPrimaryKey: true, fakerGenerator: () => faker.number.int({ min: 1001, max: 99999 }) },
      { name: 'ticket_code', logicalType: 'VARCHAR', fakerGenerator: () => `CIV-${faker.string.alphanumeric(6).toUpperCase()}` },
      { name: 'ward_zone', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Ward 12 North', 'Ward 04 Central', 'Ward 19 East', 'Ward 08 South', 'Ward 27 West', 'Ward 15 Ring Rd']) },
      { name: 'location_landmark', logicalType: 'VARCHAR', fakerGenerator: () => `${faker.location.street()} Junction` },
      { name: 'issue_type', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Deep Pothole', 'Blocked Drain', 'Waterlogging', 'Broken Curb', 'Streetlight Out', 'Overflow Sensor']) },
      { name: 'severity', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['CRITICAL', 'HIGH', 'MEDIUM', 'LOW']) },
      { name: 'status', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'RESOLVED']) },
      { name: 'reported_at', logicalType: 'TIMESTAMP', fakerGenerator: () => faker.date.recent({ days: 30 }).toISOString().replace('T', ' ').substring(0, 19) },
    ];
  }

  // Collectibles, K-Pop Photocards, Sneakers, Vinyl, Thrift & Cosplay
  if (hasAny(['kpop', 'photocard', 'sneaker', 'resale', 'cosplay', 'anime', 'vinyl', 'collectible', 'merch', 'thrift', 'jacket', 'vintage', 'boardgame', 'flea'])) {
    return [
      { name: 'id', logicalType: 'INTEGER', isPrimaryKey: true, fakerGenerator: () => faker.number.int({ min: 101, max: 9999 }) },
      { name: 'sku_code', logicalType: 'VARCHAR', fakerGenerator: () => `COL-${faker.string.alphanumeric(6).toUpperCase()}` },
      { name: 'item_title', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Limited Holo Edition', 'First Press Variant', 'Tour Exclusive Card', 'Deadstock Runner', 'Vintage Denim Piece', 'Deluxe Box Set', 'Signed Studio Print']) },
      { name: 'edition_rarity', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Common', 'Rare', 'Ultra Rare', 'Limited Drop', 'Grail']) },
      { name: 'condition_grade', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Mint (10)', 'Near Mint (9)', 'Excellent', 'Good']) },
      { name: 'seller_name', logicalType: 'VARCHAR', fakerGenerator: () => `${faker.person.firstName()} ${faker.person.lastName()}` },
      { name: 'ask_price_usd', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: 12, max: 680, fractionDigits: 2 }).toFixed(2)) },
      { name: 'listed_at', logicalType: 'TIMESTAMP', fakerGenerator: () => faker.date.recent({ days: 45 }).toISOString().replace('T', ' ').substring(0, 19) },
    ];
  }

  // Temple Donations, Community Funds, Tuition Coaching & Saree Loom Batches
  if (hasAny(['temple', 'donation', 'charity', 'ngo', 'tuition', 'coaching', 'batch', 'saree', 'loom', 'handloom', 'astrology', 'ayurveda', 'horoscope', 'kundli'])) {
    return [
      { name: 'id', logicalType: 'INTEGER', isPrimaryKey: true, fakerGenerator: () => faker.number.int({ min: 101, max: 9999 }) },
      { name: 'receipt_no', logicalType: 'VARCHAR', fakerGenerator: () => `REC-${faker.string.numeric(6)}` },
      { name: 'member_name', logicalType: 'VARCHAR', fakerGenerator: () => `${faker.person.firstName()} ${faker.person.lastName()}` },
      { name: 'category', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['General Fund', 'Special Seva', 'Annual Batch', 'Artisan Lot', 'Consultation', 'Community Drive']) },
      { name: 'city', logicalType: 'VARCHAR', fakerGenerator: () => faker.location.city() },
      { name: 'amount', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: 100, max: 25000, fractionDigits: 2 }).toFixed(2)) },
      { name: 'payment_mode', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['UPI', 'Bank Transfer', 'Cash', 'Card']) },
      { name: 'recorded_at', logicalType: 'TIMESTAMP', fakerGenerator: () => faker.date.recent({ days: 60 }).toISOString().replace('T', ' ').substring(0, 19) },
    ];
  }

  // Pet Cafes, Glamping, Escape Rooms, Laundry & Niche Local Services
  if (hasAny(['cafe', 'cat', 'dog', 'adoption', 'glamping', 'airbnb', 'haunted', 'escape', 'laundry', 'grooming', 'tattoo', 'coverup', 'pottery', 'kiln', 'scuba'])) {
    return [
      { name: 'id', logicalType: 'INTEGER', isPrimaryKey: true, fakerGenerator: () => faker.number.int({ min: 101, max: 9999 }) },
      { name: 'booking_code', logicalType: 'VARCHAR', fakerGenerator: () => `BKG-${faker.string.alphanumeric(6).toUpperCase()}` },
      { name: 'guest_name', logicalType: 'VARCHAR', fakerGenerator: () => `${faker.person.firstName()} ${faker.person.lastName()}` },
      { name: 'package_name', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Standard Session', 'Weekend Pass', 'Private Room', 'Express Pickup', 'Guided Experience', 'Full Day Access']) },
      { name: 'rating_score', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: 3.6, max: 5.0, fractionDigits: 1 }).toFixed(1)) },
      { name: 'fee_usd', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: 15, max: 320, fractionDigits: 2 }).toFixed(2)) },
      { name: 'booking_status', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['CONFIRMED', 'CHECKED_IN', 'COMPLETED', 'CANCELLED']) },
      { name: 'scheduled_at', logicalType: 'TIMESTAMP', fakerGenerator: () => faker.date.recent({ days: 30 }).toISOString().replace('T', ' ').substring(0, 19) },
    ];
  }

  return null;
}

/**
 * Dynamically synthesizes an authentic, zero-slop relational schema for any
 * unforeseen table name using morphological noun-archetype decomposition.
 */
export function generateContextualSchema(singularName: string, tokens: string[] = []): DomainColumnSpec[] {
  const clean = singularName.replace(/[^a-zA-Z0-9]/g, '').toLowerCase() || 'entity';
  const label = clean.charAt(0).toUpperCase() + clean.slice(1);

  const pack = matchContextualDomainPack(singularName, tokens);
  if (pack) return pack;

  const isOccurrence = tokens.some((t) =>
    ['shot', 'eruption', 'sighting', 'launch', 'drop', 'incident', 'session', 'visit', 'trip', 'run', 'shift', 'donation', 'claim'].includes(t)
  );
  if (isOccurrence) {
    return [
      { name: 'id', logicalType: 'INTEGER', isPrimaryKey: true, fakerGenerator: () => faker.number.int({ min: 1001, max: 9999 }) },
      { name: `${clean}_code`, logicalType: 'VARCHAR', fakerGenerator: () => `${clean.slice(0, 3).toUpperCase()}-${faker.string.alphanumeric(6).toUpperCase()}` },
      { name: 'category', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Primary', 'Scheduled', 'Priority', 'Routine']) },
      { name: 'region', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['North America', 'Europe West', 'Asia Pacific', 'Latin America']) },
      { name: 'intensity_score', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: 10.0, max: 99.0, fractionDigits: 1 }).toFixed(1)) },
      { name: 'status', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['VERIFIED', 'ACTIVE', 'COMPLETED', 'PENDING']) },
      { name: 'occurred_at', logicalType: 'TIMESTAMP', fakerGenerator: () => faker.date.recent({ days: 45 }).toISOString().replace('T', ' ').substring(0, 19) },
    ];
  }

  const isPlaceOrFacility = tokens.some((t) =>
    ['colony', 'garden', 'park', 'sanctuary', 'studio', 'shop', 'hub', 'lab', 'vault', 'clinic', 'campus', 'warehouse', 'depot', 'harbor', 'tower'].includes(t)
  );
  if (isPlaceOrFacility) {
    return [
      { name: 'id', logicalType: 'INTEGER', isPrimaryKey: true, fakerGenerator: () => faker.number.int({ min: 1001, max: 9999 }) },
      { name: `${clean}_code`, logicalType: 'VARCHAR', fakerGenerator: () => `${clean.slice(0, 3).toUpperCase()}-${faker.string.numeric(4)}` },
      { name: `${clean}_name`, logicalType: 'VARCHAR', fakerGenerator: () => `${faker.location.city()} ${label}` },
      { name: 'city', logicalType: 'VARCHAR', fakerGenerator: () => faker.location.city() },
      { name: 'capacity', logicalType: 'INTEGER', fakerGenerator: () => faker.number.int({ min: 25, max: 1200 }) },
      { name: 'status', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['OPEN', 'ACTIVE', 'AT_CAPACITY', 'MAINTENANCE']) },
      { name: 'established_year', logicalType: 'INTEGER', fakerGenerator: () => faker.number.int({ min: 2012, max: 2026 }) },
    ];
  }

  // Morphological State, Condition, Process & Lifecycle nouns (e.g. compliance, parenting, mentorship, arbitration)
  const isStateOrProcess = /(ancy|ency|tion|sion|ment|ness|ity|ship|hood|ing)$/.test(clean) && clean.length >= 6;
  if (isStateOrProcess) {
    return [
      { name: 'id', logicalType: 'INTEGER', isPrimaryKey: true, fakerGenerator: () => faker.number.int({ min: 1001, max: 9999 }) },
      { name: 'case_ref', logicalType: 'VARCHAR', fakerGenerator: () => `${clean.slice(0, 3).toUpperCase()}-${faker.string.numeric(5)}` },
      { name: 'subject', logicalType: 'VARCHAR', fakerGenerator: () => `${label} Cohort ${faker.string.alpha({ length: 1, casing: 'upper' })}-${faker.number.int({ min: 1, max: 9 })}` },
      { name: 'stage', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Initial Intake', 'Active Progression', 'Milestone Review', 'Completed']) },
      { name: 'duration_days', logicalType: 'INTEGER', fakerGenerator: () => faker.number.int({ min: 5, max: 180 }) },
      { name: 'priority', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Standard', 'Elevated', 'Routine', 'Focused']) },
      { name: 'updated_at', logicalType: 'TIMESTAMP', fakerGenerator: () => faker.date.recent({ days: 45 }).toISOString().replace('T', ' ').substring(0, 19) },
    ];
  }

  // Neutral real-world entity fallback (zero sci-fi Vertex/Solstice slop, zero #123 hashes)
  return [
    { name: 'id', logicalType: 'INTEGER', isPrimaryKey: true, fakerGenerator: () => faker.number.int({ min: 1001, max: 9999 }) },
    { name: 'record_code', logicalType: 'VARCHAR', fakerGenerator: () => `${clean.slice(0, 3).toUpperCase()}-${faker.string.alphanumeric(6).toUpperCase()}` },
    { name: `${clean}_label`, logicalType: 'VARCHAR', fakerGenerator: () => `${faker.location.city()} ${label} Group` },
    { name: 'classification', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['Standard', 'Regional', 'Priority', 'General']) },
    { name: 'metric_value', logicalType: 'NUMERIC', fakerGenerator: () => parseFloat(faker.number.float({ min: 15.0, max: 98.5, fractionDigits: 1 }).toFixed(1)) },
    { name: 'status', logicalType: 'VARCHAR', fakerGenerator: () => faker.helpers.arrayElement(['ACTIVE', 'VERIFIED', 'IN_REVIEW', 'ARCHIVED']) },
    { name: 'updated_at', logicalType: 'TIMESTAMP', fakerGenerator: () => faker.date.recent({ days: 45 }).toISOString().replace('T', ' ').substring(0, 19) },
  ];
}
