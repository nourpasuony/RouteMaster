import path from 'path';
import fs from 'fs';
import process from 'process';
import { fileURLToPath } from 'url';

import { IO } from './lib/io.js';
import { Normalizer } from './lib/normalizer.js';
import { DedupeService } from './lib/dedupe.js';
import { Planner } from './lib/planner.js';
import { ReconciliationService } from './lib/reconcile.js';
import { formatDateTimeLocal } from './lib/utils.js';

class CLIArgumentParser {
  static parse(argv) {
    return argv.slice(2).reduce((args, arg) => {
      const match = arg.match(/^--([^=]+)=(.*)$/);
      if (match) args[match[1]] = match[2];
      return args;
    }, {});
  }
}

class OrderProcessingApp {
  constructor({ io, normalizer, deduper, planner, reconciler }) {
    this.io = io;
    this.normalizer = normalizer;
    this.deduper = deduper;
    this.planner = planner;
    this.reconciler = reconciler;
    this.cwd = process.cwd();
  }

  async run(args) {
    const { ordersPath, couriersPath, zonesPath, logPath } = this.resolvePaths(args);

    const zonesMap = await this.io.readZonesCsv(zonesPath);
    const rawOrders = await this.io.readJsonArray(ordersPath, 'orders');
    const rawCouriers = await this.io.readJsonArray(couriersPath, 'couriers');
    const rawLogs = await this.io.readLogCsv(logPath);

    const normalizedOrders = this.normalizeOrders(rawOrders, zonesMap);
    const { uniqueOrders, dedupeWarnings } = this.deduper.mergeOrders(normalizedOrders);
    this.handleWarnings(dedupeWarnings);

    this.sortOrders(uniqueOrders);
    const cleanOrdersPath = path.join(this.cwd, 'clean_orders.json');
    await this.io.writeJson(cleanOrdersPath, uniqueOrders);

    const normalizedCouriers = rawCouriers.map(c => this.normalizer.normalizeCourier(c));
    const plan = this.generatePlan(uniqueOrders, normalizedCouriers);
    const planPath = path.join(this.cwd, 'plan.json');
    await this.io.writeJson(planPath, plan);

    const reconciliation = this.reconciler.reconcile(plan, uniqueOrders, rawLogs, normalizedCouriers);
    this.sortReconciliation(reconciliation);
    const reconciliationPath = path.join(this.cwd, 'reconciliation.json');
    await this.io.writeJson(reconciliationPath, reconciliation);

    this.logOutput([cleanOrdersPath, planPath, reconciliationPath]);
  }

  resolvePaths(args) {
    return {
      ordersPath: path.resolve(args.orders || path.join(this.cwd, 'orders.json')),
      couriersPath: path.resolve(args.couriers || path.join(this.cwd, 'couriers.json')),
      zonesPath: path.resolve(args.zones || path.join(this.cwd, 'zones.csv')),
      logPath: path.resolve(args.log || path.join(this.cwd, 'log.csv')),
    };
  }

  normalizeOrders(rawOrders, zonesMap) {
    this.normalizer.setZonesMap(zonesMap);
    return rawOrders.map((order, idx) => this.normalizer.normalizeOrderRaw(order, idx));
  }

  handleWarnings(warnings) {
    if (!Array.isArray(warnings) || warnings.length === 0) return;
    const warningFile = path.join(this.cwd, 'clean_warnings.log');
    const content = warnings.map(w => `[${formatDateTimeLocal(new Date())}] ${w}`).join('\n');
    fs.writeFileSync(warningFile, content);
  }

  sortOrders(orders) {
    orders.sort((a, b) => a.orderId.localeCompare(b.orderId));
  }

  generatePlan(orders, couriers) {
    const plan = this.planner.plan(orders, couriers);
    plan.assignments.sort((a, b) =>
      a.orderId.localeCompare(b.orderId) || a.courierId.localeCompare(b.courierId)
    );
    plan.unassigned.sort((a, b) => a.orderId.localeCompare(b.orderId));
    plan.capacityUsage.sort((a, b) => a.courierId.localeCompare(b.courierId));
    return plan;
  }

  sortReconciliation(reconciliation) {
    Object.keys(reconciliation).forEach(key => {
      if (Array.isArray(reconciliation[key])) reconciliation[key].sort();
    });
  }

  logOutput(files) {
    console.log('Generated outputs:');
    files.forEach(file => console.log(`- ${file}`));
  }
}

(async () => {
  try {
    const args = CLIArgumentParser.parse(process.argv);
    const io = new IO();
    const normalizer = new Normalizer();
    const deduper = new DedupeService(normalizer);
    const planner = new Planner({ enforceCapacity: false });
    const reconciler = new ReconciliationService(normalizer);

    const app = new OrderProcessingApp({ io, normalizer, deduper, planner, reconciler });
    await app.run(args);
  } catch (err) {
    console.error('Fatal error:', err?.stack || err);
    process.exit(1);
  }
})();
