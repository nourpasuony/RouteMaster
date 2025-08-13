import {
  parseDateTimeLocal,
  normalizeOrderId,
  normalizeCourierId
} from './utils.js';

export class ReconciliationService {
  constructor(normalizer) {
    this.normalizer = normalizer;
  }

  /**
   * Compare planned assignments vs actual logs and return discrepancies
   */
  reconcile(plan, cleanOrders, rawLogs, normalizedCouriers) {
    const planMap = new Map(plan.assignments.map(a => [a.orderId, a.courierId]));
    const orderById = new Map(cleanOrders.map(o => [o.orderId, o]));
    const logs = this.normalizeLogs(rawLogs);

    const logsByOrder = this.groupLogsByOrder(logs);

    const missing = this.findMissing(planMap, logsByOrder);
    const unexpected = this.findUnexpected(logsByOrder, orderById);
    const duplicate = this.findDuplicates(logsByOrder);
    const late = this.findLateDeliveries(logsByOrder, orderById);
    const misassigned = this.findMisassigned(logsByOrder, planMap);
    const overloadedCouriers = this.findOverloadedCouriers(
      logsByOrder,
      orderById,
      normalizedCouriers
    );

    return { missing, unexpected, duplicate, late, misassigned, overloadedCouriers };
  }

  /**
   * Normalize raw logs with parsed timestamps and IDs
   */
  normalizeLogs(rawLogs) {
    return rawLogs.map(l => ({
      orderId: normalizeOrderId(l.orderId),
      courierId: normalizeCourierId(l.courierId),
      deliveredAt: l.deliveredAt,
      deliveredTs: (() => {
        const d = parseDateTimeLocal(l.deliveredAt);
        return d ? d.getTime() : NaN;
      })()
    }));
  }

  /**
   * Group logs by order ID
   */
  groupLogsByOrder(logs) {
    const map = new Map();
    for (const log of logs) {
      if (!map.has(log.orderId)) map.set(log.orderId, []);
      map.get(log.orderId).push(log);
    }
    return map;
  }

  findMissing(planMap, logsByOrder) {
    const missing = [];
    for (const orderId of planMap.keys()) {
      if (!logsByOrder.has(orderId)) missing.push(orderId);
    }
    return missing;
  }

  findUnexpected(logsByOrder, orderById) {
    const unexpected = [];
    for (const orderId of logsByOrder.keys()) {
      if (!orderById.has(orderId)) unexpected.push(orderId);
    }
    return unexpected;
  }

  findDuplicates(logsByOrder) {
    const duplicate = [];
    for (const [orderId, entries] of logsByOrder.entries()) {
      if (entries.length > 1) duplicate.push(orderId);
    }
    return duplicate;
  }

  findLateDeliveries(logsByOrder, orderById) {
    const late = [];
    for (const [orderId, entries] of logsByOrder.entries()) {
      const order = orderById.get(orderId);
      if (!order) continue;
      const earliest = entries.reduce(
        (min, e) => isNaN(e.deliveredTs) ? min : Math.min(min, e.deliveredTs),
        Infinity
      );
      if (earliest !== Infinity && earliest > order.deadlineTs) {
        late.push(orderId);
      }
    }
    return late;
  }

  findMisassigned(logsByOrder, planMap) {
    const misassigned = [];
    for (const [orderId, entries] of logsByOrder.entries()) {
      const plannedCourier = planMap.get(orderId);
      if (!plannedCourier) continue;
      if (entries.some(e => e.courierId !== plannedCourier)) {
        misassigned.push(orderId);
      }
    }
    return misassigned;
  }

  findOverloadedCouriers(logsByOrder, orderById, normalizedCouriers) {
    const courierById = new Map(normalizedCouriers.map(c => [c.courierId, c]));
    const deliveredWeightByCourier = new Map();

    for (const [orderId, entries] of logsByOrder.entries()) {
      const order = orderById.get(orderId);
      if (!order) continue;
      entries.sort((a, b) =>
        a.deliveredTs - b.deliveredTs || a.courierId.localeCompare(b.courierId)
      );
      const courierId = entries[0].courierId;
      deliveredWeightByCourier.set(
        courierId,
        (deliveredWeightByCourier.get(courierId) || 0) + (order.weight || 0)
      );
    }

    const overloaded = [];
    for (const [courierId, totalWeight] of deliveredWeightByCourier.entries()) {
      const courier = courierById.get(courierId);
      if (courier && totalWeight > courier.dailyCapacity) {
        overloaded.push(courierId);
      }
    }

    return overloaded;
  }
}
