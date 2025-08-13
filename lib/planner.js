export class Planner {
  constructor({ enforceCapacity = false } = {}) {
    this.options = { enforceCapacity: Boolean(enforceCapacity) };
  }

  /**
   * Main entry: assign orders to couriers
   */
  plan(orders, couriers) {
    const assignments = [];
    const unassigned = [];
    const loadByCourier = new Map(couriers.map((c) => [c.courierId, 0]));

    const groupsByDeadline = this.groupOrdersByDeadline(orders);
    const sortedDeadlines = [...groupsByDeadline.keys()].sort((a, b) => a - b);

    for (const deadlineTs of sortedDeadlines) {
      const group = groupsByDeadline
        .get(deadlineTs)
        .sort((a, b) => a.orderId.localeCompare(b.orderId));

      const useLoadFirst = group.length > 1;

      for (const order of group) {
        const candidates = couriers.filter((c) =>
          this.isEligible(c, order, loadByCourier)
        );

        if (candidates.length === 0) {
          unassigned.push({
            orderId: order.orderId,
            reason: "no_supported_courier_or_capacity",
          });
          continue;
        }

        this.sortCandidates(candidates, loadByCourier, useLoadFirst);

        const chosen = candidates[0];
        assignments.push({
          orderId: order.orderId,
          courierId: chosen.courierId,
        });
        loadByCourier.set(
          chosen.courierId,
          (loadByCourier.get(chosen.courierId) || 0) + (order.weight || 0)
        );
      }
    }

    const capacityUsage = this.getCapacityUsage(loadByCourier);

    return { assignments, unassigned, capacityUsage };
  }

  /**
   * Groups orders by deadline timestamp
   */
  groupOrdersByDeadline(orders) {
    const map = new Map();
    for (const order of orders) {
      if (!map.has(order.deadlineTs)) map.set(order.deadlineTs, []);
      map.get(order.deadlineTs).push(order);
    }
    return map;
  }

  /**
   * Checks if a courier can take an order
   */
  isEligible(courier, order, loadByCourier) {
    const city = order.city;
    const zTokens = Array.isArray(order.zoneTokens) ? order.zoneTokens : [];

    const covers =
      courier.zonesCovered.includes(city) ||
      zTokens.some((z) => courier.zonesCovered.includes(z));

    if (!covers) return false;
    if (order.paymentType === "COD" && !courier.acceptsCOD) return false;
    if (courier.exclusions?.includes(order.productType)) return false;

    if (this.options.enforceCapacity) {
      const currentLoad = loadByCourier.get(courier.courierId) || 0;
      if (currentLoad + (order.weight || 0) > courier.dailyCapacity)
        return false;
    }

    return true;
  }

  /**
   * Sorts candidate couriers based on load, priority, and ID
   */
  sortCandidates(candidates, loadByCourier, useLoadFirst) {
    candidates.sort((a, b) => {
      const la = loadByCourier.get(a.courierId) || 0;
      const lb = loadByCourier.get(b.courierId) || 0;

      if (useLoadFirst) {
        if (la !== lb) return la - lb;
        if (a.priority !== b.priority) return a.priority - b.priority;
        return a.courierId.localeCompare(b.courierId);
      } else {
        if (a.priority !== b.priority) return a.priority - b.priority;
        if (la !== lb) return la - lb;
        return a.courierId.localeCompare(b.courierId);
      }
    });
  }

  /**
   * Returns sorted list of courier capacity usage
   */
  getCapacityUsage(loadByCourier) {
    return [...loadByCourier.entries()]
      .map(([courierId, totalWeight]) => ({ courierId, totalWeight }))
      .sort((a, b) => a.courierId.localeCompare(b.courierId));
  }
}
