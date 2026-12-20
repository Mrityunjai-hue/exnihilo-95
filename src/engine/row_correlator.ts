/**
 * row_correlator.ts — Intra-Row Statistical & Relational Correlator (Layer 4)
 *
 * Enforces realistic mathematical, temporal, demographic, and lifecycle integrity
 * across columns within the same synthetic row.
 */

function formatTimestampLike(sourceStr: string, date: Date): string {
  if (sourceStr.includes('T') || sourceStr.endsWith('Z')) {
    return date.toISOString().replace('T', ' ').substring(0, 19);
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function deterministicOffset(seedStr: string, max: number): number {
  let h = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (Math.abs(h) % max) + 1;
}

export function correlateRow(row: Record<string, any>, _tableName = ''): Record<string, any> {
  const keys = Object.keys(row);
  const keyMap = new Map<string, string>();
  for (const k of keys) {
    keyMap.set(k.toLowerCase(), k);
  }

  // ── 1. Full Name & Email Alignment ───────────────────────────────────────────
  const firstNameKey = keyMap.get('first_name') || keyMap.get('firstname');
  const lastNameKey = keyMap.get('last_name') || keyMap.get('lastname');
  const fullNameKey = keyMap.get('name') || keyMap.get('full_name') || keyMap.get('customer_name');
  const emailKey = keyMap.get('email') || keyMap.get('email_address') || keyMap.get('user_email');

  if (firstNameKey && lastNameKey) {
    const fName = String(row[firstNameKey] || '').trim();
    const lName = String(row[lastNameKey] || '').trim();

    if (fullNameKey && fName && lName) {
      row[fullNameKey] = `${fName} ${lName}`;
    }

    if (emailKey && fName && lName) {
      const cleanF = fName.toLowerCase().replace(/[^a-z0-9]/g, '');
      const cleanL = lName.toLowerCase().replace(/[^a-z0-9]/g, '');
      const currentEmail = String(row[emailKey] || '');
      const domain = currentEmail.includes('@') ? currentEmail.split('@')[1] : 'example.com';
      row[emailKey] = `${cleanF}.${cleanL}@${domain}`;
    }
  }

  // ── 2. Age and Birthdate Alignment ───────────────────────────────────────────
  const ageKey = keyMap.get('age');
  const dobKey = keyMap.get('dob') || keyMap.get('birth_date');

  if (ageKey && dobKey) {
    const currentYear = new Date().getFullYear();
    const ageVal = Number(row[ageKey]);
    if (!isNaN(ageVal) && ageVal > 0) {
      const birthYear = currentYear - ageVal;
      const currentDob = String(row[dobKey] || '1990-05-15');
      const monthDay = currentDob.includes('-') && currentDob.split('-').length >= 3
        ? `${currentDob.split('-')[1]}-${currentDob.split('-')[2]}`
        : '06-15';
      row[dobKey] = `${birthYear}-${monthDay}`;
    }
  }

  // ── 3. E-Commerce & Monetary Math (quantity * unit_price = total) ────────────
  const qtyKey = keyMap.get('quantity') || keyMap.get('qty') || keyMap.get('item_count');
  const priceKey = keyMap.get('unit_price') || keyMap.get('price') || keyMap.get('item_price');
  const totalKey = keyMap.get('total') || keyMap.get('total_amount') || keyMap.get('subtotal') || keyMap.get('order_total') || keyMap.get('amount');

  if (qtyKey && priceKey && totalKey) {
    const q = Number(row[qtyKey]);
    const p = Number(row[priceKey]);
    if (!isNaN(q) && !isNaN(p) && q > 0 && p > 0) {
      row[totalKey] = parseFloat((q * p).toFixed(2));
    }
  }

  // Subtotal + Tax = Total
  const subtotalKey = keyMap.get('subtotal');
  const taxKey = keyMap.get('tax') || keyMap.get('tax_amount');
  const discountKey = keyMap.get('discount') || keyMap.get('discount_amount');
  const grandTotalKey = keyMap.get('total') || keyMap.get('grand_total') || keyMap.get('total_amount');

  if (subtotalKey && discountKey) {
    const sub = Number(row[subtotalKey]);
    const disc = Number(row[discountKey]);
    if (!isNaN(sub) && !isNaN(disc) && sub > 0 && disc > sub * 0.5) {
      row[discountKey] = parseFloat((sub * 0.1).toFixed(2));
    }
  }

  if (subtotalKey && taxKey && grandTotalKey && subtotalKey !== grandTotalKey) {
    const sub = Number(row[subtotalKey]);
    if (!isNaN(sub) && sub > 0) {
      const disc = discountKey ? Math.max(0, Number(row[discountKey]) || 0) : 0;
      const taxable = Math.max(0, sub - Math.min(sub, disc));
      const taxVal = parseFloat((taxable * 0.08).toFixed(2));
      row[taxKey] = taxVal;
      row[grandTotalKey] = parseFloat((taxable + taxVal).toFixed(2));
    }
  }

  // Align synonym monetary totals within the same row (e.g. total_usd <-> total_amount <-> order_total)
  const moneyTotalAliases = ['total_usd', 'total_amount', 'order_total', 'grand_total', 'net_total', 'total']
    .map((alias) => keyMap.get(alias))
    .filter((k): k is string => Boolean(k));
  if (moneyTotalAliases.length > 1) {
    const anchorKey = moneyTotalAliases.find((k) => Number.isFinite(Number(row[k])) && Number(row[k]) > 0);
    if (anchorKey) {
      const anchorVal = parseFloat(Number(row[anchorKey]).toFixed(2));
      for (const aliasKey of moneyTotalAliases) {
        if (aliasKey !== anchorKey) row[aliasKey] = anchorVal;
      }
    }
  }

  // ── 4. Temporal Integrity (100% deterministic — zero Math.random()) ──────────
  const createdKey = keyMap.get('created_at') || keyMap.get('creation_date') || keyMap.get('registered_at');
  const updatedKey = keyMap.get('updated_at') || keyMap.get('last_modified');

  if (createdKey && updatedKey && row[createdKey] && row[updatedKey]) {
    const createdMs = new Date(row[createdKey]).getTime();
    const updatedMs = new Date(row[updatedKey]).getTime();
    if (!isNaN(createdMs) && !isNaN(updatedMs) && updatedMs < createdMs) {
      const hrs = deterministicOffset(`${_tableName}:${row[createdKey]}:upd`, 72);
      const advanced = new Date(createdMs + hrs * 3600 * 1000);
      row[updatedKey] = formatTimestampLike(String(row[createdKey]), advanced);
    }
  }

  // start_date <= end_date
  const startKey = keyMap.get('start_date') || keyMap.get('checkin_date') || keyMap.get('departure_time') || keyMap.get('hire_date');
  const endKey = keyMap.get('end_date') || keyMap.get('checkout_date') || keyMap.get('arrival_time') || keyMap.get('termination_date');

  if (startKey && endKey && row[startKey] && row[endKey]) {
    const startMs = new Date(row[startKey]).getTime();
    const endMs = new Date(row[endKey]).getTime();
    if (!isNaN(startMs) && !isNaN(endMs) && endMs < startMs) {
      const days = deterministicOffset(`${_tableName}:${row[startKey]}:end`, 14);
      const advanced = new Date(startMs + days * 86400 * 1000);
      row[endKey] = String(row[startKey]).includes(':')
        ? formatTimestampLike(String(row[startKey]), advanced)
        : formatTimestampLike(String(row[startKey]), advanced).split(' ')[0];
    }
  }

  // order_date <= shipped_at <= delivered_at
  const orderDateKey = keyMap.get('order_date') || keyMap.get('placed_at');
  const shippedDateKey = keyMap.get('shipped_at') || keyMap.get('shipped_date');
  const deliveredDateKey = keyMap.get('delivered_at') || keyMap.get('delivered_date');
  if (orderDateKey && shippedDateKey && row[orderDateKey] && row[shippedDateKey]) {
    const oMs = new Date(row[orderDateKey]).getTime();
    const sMs = new Date(row[shippedDateKey]).getTime();
    if (!isNaN(oMs) && !isNaN(sMs) && sMs < oMs) {
      const adv = new Date(oMs + deterministicOffset(`${row[orderDateKey]}:shp`, 3) * 86400 * 1000);
      row[shippedDateKey] = String(row[shippedDateKey]).includes(':')
        ? formatTimestampLike(String(row[shippedDateKey]), adv)
        : formatTimestampLike(String(row[shippedDateKey]), adv).split(' ')[0];
    }
  }
  if (shippedDateKey && deliveredDateKey && row[shippedDateKey] && row[deliveredDateKey]) {
    const sMs = new Date(row[shippedDateKey]).getTime();
    const dMs = new Date(row[deliveredDateKey]).getTime();
    if (!isNaN(sMs) && !isNaN(dMs) && dMs < sMs) {
      const adv = new Date(sMs + deterministicOffset(`${row[shippedDateKey]}:dlv`, 5) * 86400 * 1000);
      row[deliveredDateKey] = String(row[deliveredDateKey]).includes(':')
        ? formatTimestampLike(String(row[deliveredDateKey]), adv)
        : formatTimestampLike(String(row[deliveredDateKey]), adv).split(' ')[0];
    }
  }

  // ── 5. Status & Lifecycle State Machine ──────────────────────────────────────
  const statusKey = keyMap.get('status') || keyMap.get('order_status');
  const shippedKey = keyMap.get('shipped_at') || keyMap.get('shipped_date');
  const deliveredKey = keyMap.get('delivered_at') || keyMap.get('delivered_date');
  const cancelledKey = keyMap.get('cancelled_at') || keyMap.get('cancelled_date');

  if (statusKey && row[statusKey]) {
    const statusVal = String(row[statusKey]).toUpperCase();
    if (statusVal === 'PENDING' || statusVal === 'PROCESSING' || statusVal === 'PLACED') {
      if (shippedKey) row[shippedKey] = null;
      if (deliveredKey) row[deliveredKey] = null;
      if (cancelledKey) row[cancelledKey] = null;
    } else if (statusVal === 'CANCELLED') {
      if (shippedKey) row[shippedKey] = null;
      if (deliveredKey) row[deliveredKey] = null;
      if (cancelledKey && !row[cancelledKey]) {
        row[cancelledKey] = new Date().toISOString().replace('T', ' ').substring(0, 19);
      }
    } else if (statusVal === 'SHIPPED') {
      if (deliveredKey) row[deliveredKey] = null;
      if (cancelledKey) row[cancelledKey] = null;
      if (shippedKey && !row[shippedKey]) {
        row[shippedKey] = new Date().toISOString().replace('T', ' ').substring(0, 19);
      }
    }
  }

  // ── 6. Strictly Positive Constraints ─────────────────────────────────────────
  for (const k of keys) {
    const lk = k.toLowerCase();
    if (
      lk === 'age' ||
      lk === 'quantity' ||
      lk === 'qty' ||
      lk.includes('count') ||
      lk.includes('price') ||
      lk.includes('cost') ||
      lk.includes('fee')
    ) {
      const val = Number(row[k]);
      if (!isNaN(val) && val < 0) {
        row[k] = Math.abs(val);
      }
    }
  }

  return row;
}

/**
 * Cross-Table Invariant Solver (Layer 5)
 * Enforces deterministic temporal ordering, refund <= payment caps,
 * and parent order total reconciliation after all tables are generated.
 */
export function reconcileCrossTableInvariants(
  rowsByTable: Map<string, Record<string, any>[]>,
  relationships: Array<{ parentTable: string; childTable: string; parentColumns: string[]; childColumns: string[] }>
): void {
  const findCol = (row: Record<string, any>, candidates: string[]): string | undefined => {
    const keys = Object.keys(row);
    for (const c of candidates) {
      const hit = keys.find((k) => k.toLowerCase() === c);
      if (hit) return hit;
    }
    return undefined;
  };

  for (const rel of relationships) {
    if (rel.parentTable === rel.childTable) continue;
    const parentRows = rowsByTable.get(rel.parentTable);
    const childRows = rowsByTable.get(rel.childTable);
    if (!parentRows?.length || !childRows?.length) continue;
    const pKey = rel.parentColumns[0];
    const cKey = rel.childColumns[0];
    if (!pKey || !cKey) continue;

    const parentMap = new Map<string, Record<string, any>>();
    for (const p of parentRows) {
      if (p[pKey] !== null && p[pKey] !== undefined) parentMap.set(String(p[pKey]), p);
    }

    const parentDateCandidates = ['signup_date', 'registered_at', 'joined_at', 'created_at', 'order_date', 'hire_date'];
    const childDateCandidates = ['order_date', 'placed_at', 'visited_at', 'transaction_date', 'created_at', 'payment_date'];
    const isLineItem = /item|detail|line/i.test(rel.childTable);
    const isRefund = /refund|chargeback|reversal/i.test(rel.childTable);
    const sumByParent = new Map<string, number>();

    for (let i = 0; i < childRows.length; i++) {
      const child = childRows[i];
      const fkVal = child[cKey];
      if (fkVal === null || fkVal === undefined) continue;
      const parent = parentMap.get(String(fkVal));
      if (!parent) continue;

      // 1. Temporal ordering: child event date >= parent signup/created/order date
      const pDateCol = findCol(parent, parentDateCandidates);
      const cDateCol = findCol(child, childDateCandidates);
      if (pDateCol && cDateCol && parent[pDateCol] && child[cDateCol]) {
        const pMs = new Date(parent[pDateCol]).getTime();
        const cMs = new Date(child[cDateCol]).getTime();
        if (!isNaN(pMs) && !isNaN(cMs) && cMs < pMs) {
          const days = deterministicOffset(`${rel.childTable}:${i}:${parent[pDateCol]}`, 30);
          const fixed = new Date(pMs + days * 86400 * 1000);
          child[cDateCol] = String(child[cDateCol]).includes(':')
            ? formatTimestampLike(String(child[cDateCol]), fixed)
            : formatTimestampLike(String(child[cDateCol]), fixed).split(' ')[0];
        }
      }

      // 2. Refund <= Payment amount
      if (isRefund) {
        const pAmtCol = findCol(parent, ['amount', 'total', 'total_amount', 'total_usd', 'paid_amount']);
        const cAmtCol = findCol(child, ['refund_amount', 'amount', 'total']);
        if (pAmtCol && cAmtCol) {
          const pAmt = Number(parent[pAmtCol]);
          const cAmt = Number(child[cAmtCol]);
          if (Number.isFinite(pAmt) && pAmt > 0 && Number.isFinite(cAmt) && cAmt > pAmt) {
            child[cAmtCol] = parseFloat((pAmt * 0.5).toFixed(2));
          }
        }
      }

      // 3. Accumulate line items for parent total rollup
      if (isLineItem) {
        const lineAmtCol = findCol(child, ['line_total', 'subtotal', 'total_price', 'total', 'total_amount', 'amount']);
        if (lineAmtCol) {
          const amt = Number(child[lineAmtCol]);
          if (Number.isFinite(amt) && amt >= 0) {
            sumByParent.set(String(fkVal), (sumByParent.get(String(fkVal)) || 0) + amt);
          }
        }
      }
    }

    // Apply parent total rollups (e.g., orders.total = SUM(order_items.line_total))
    if (isLineItem && sumByParent.size > 0) {
      for (const parent of parentRows) {
        const total = sumByParent.get(String(parent[pKey]));
        if (total === undefined) continue;
        const rounded = parseFloat(total.toFixed(2));
        for (const col of ['total_usd', 'total_amount', 'order_total', 'grand_total', 'total']) {
          const pCol = findCol(parent, [col]);
          if (pCol) parent[pCol] = rounded;
        }
      }
    }
  }
}
