# AI-Assisted Logistics Cleanup & Reconciliation (Node.js CLI)

A deterministic command-line tool that:
- Cleans and normalizes messy order data (dedup, zone normalization, coercions)
- Plans courier assignments under constraints and tie-breakers
- Reconciles the plan vs. actual delivery log

No external APIs. No DB. No UI. Single entry: `main.js`.

## Requirements
- Node.js >= 18

## Files
- Input (expected in the working directory):
  - `orders.json`
  - `couriers.json`
  - `zones.csv`
  - `log.csv`
- Output:
  - `clean_orders.json`
  - `plan.json`
  - `reconciliation.json`
  - `clean_warnings.log` (optional, created if there are warnings)

## Run
```bash
npm run dev  || node main.js
```

## Behavior
- Order normalization:
  - `orderId`: trim, uppercase, strip non-alphanumerics at ends, and insert a single dash between letters and digits (e.g., `ord001` -> `ORD-001`, `ORD-002.` -> `ORD-002`).
  - `city` and `zoneHint`: mapped to canonical values via `zones.csv` (case/typo tolerant). `zoneHint` is tokenized by `-`/`,` and re-joined with ` - `.
  - `paymentType`: `COD` or `Prepaid`.
  - `productType`: lowercase.
  - `weight`: number (defaults to 0 if unparseable).
  - `deadline`: parsed as local time (`YYYY-MM-DD HH:MM` or `YYYY/MM/DD HH:MM`). Stored as `YYYY-MM-DD HH:MM`.
- Duplicate orders (same normalized `orderId`) are merged:
  - Earliest deadline kept when conflicting.
  - Non-empty fields preferred.
  - Address conflicts resolved via simple similarity; low similarity keeps earliest and emits a warning.
- Planning:
  - Coverage if a courier covers either the order `city` or any `zoneHint` token.
  - Constraints: `acceptsCOD` for COD orders, and `productType` not in courier `exclusions`.
  - Tie-breakers when selecting a courier: priority (ascending), then lowest current assigned total weight, then lexicographical `courierId`.
  - Orders are processed by earliest deadline then `orderId` to respect urgency.
  - Capacity is not hard-enforced by default to align with the public examples; use `--strict-capacity` to hard-enforce (see below).
- Reconciliation against `log.csv`:
  - `missing`: planned orders with no scans in `log.csv`.
  - `unexpected`: scanned orders not in `clean_orders.json`.
  - `duplicate`: orders scanned more than once.
  - `late`: earliest scan after the deadline.
  - `misassigned`: any scan’s `courierId` differs from planned.
  - `overloadedCouriers`: couriers whose actual delivered total weight (from logs of known orders) exceeds capacity.

## Strict capacity (optional)
By default, capacity is used for fairness (tie-breaker) but not as a hard constraint to better match the provided examples. To hard-enforce capacity, change the planner option in `main.js`:
```js
const planner = new Planner({ enforceCapacity: true });
```

## Notes
- Outputs are deterministic: all lists are sorted alphabetically.
- No third-party libraries are used.
- See `ASSUMPTIONS.md` for nuanced rules and `AI_NOTES.md` for how GPT was used.