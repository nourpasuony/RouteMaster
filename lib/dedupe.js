import { similarityRatio as defaultSimilarityRatio } from './utils.js';

export class DedupeService {
  constructor(normalizer, similarityFn = defaultSimilarityRatio) {
    this.normalizer = normalizer;
    this.similarityFn = similarityFn;
  }

  /**
   * Merge duplicate orders by orderId and apply heuristics
   * @param {Array} orders - normalized orders array
   * @returns {{ uniqueOrders: Array, warnings: Array }}
   */
  mergeOrders(orders) {
    const orderGroups = this.groupByOrderId(orders);

    const uniqueOrders = [];
    const warnings = [];

    for (const [orderId, items] of orderGroups) {
      if (items.length === 1) {
        uniqueOrders.push(items[0]);
        continue;
      }

      const { mergedOrder, mergeWarnings } = this.mergeDuplicateGroup(orderId, items);
      uniqueOrders.push(mergedOrder);
      warnings.push(...mergeWarnings);
    }

    return { uniqueOrders, warnings };
  }

  /**
   * Groups orders by orderId
   * @param {Array} orders
   * @returns {Map<string, Array>}
   */
  groupByOrderId(orders) {
    return orders.reduce((groups, order) => {
      const key = order.orderId;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(order);
      return groups;
    }, new Map());
  }

  /**
   * Merge a group of duplicate orders
   * @param {string} orderId
   * @param {Array} items
   * @returns {{ mergedOrder: Object, mergeWarnings: Array }}
   */
  mergeDuplicateGroup(orderId, items) {
    const mergeWarnings = [];

    // Sort so earliest deadline is first
    items.sort((a, b) => a.deadlineTs - b.deadlineTs);
    const baseOrder = { ...items[0], warnings: [...(items[0].warnings || [])] };

    for (let i = 1; i < items.length; i++) {
      this.mergeOrderFields(baseOrder, items[i], orderId, mergeWarnings);
    }

    return { mergedOrder: baseOrder, mergeWarnings };
  }

  /**
   * Merge fields from duplicate into base order
   */
  mergeOrderFields(base, duplicate, orderId, mergeWarnings) {
    // Earliest deadline wins
    if (duplicate.deadlineTs < base.deadlineTs) {
      base.deadlineTs = duplicate.deadlineTs;
      base.deadline = duplicate.deadline;
    }

    // Prefer non-empty fields
    this.assignIfEmpty(base, duplicate, 'city');
    this.assignIfEmpty(base, duplicate, 'zoneHint');
    this.assignIfEmptyArray(base, duplicate, 'zoneTokens');
    this.assignIfEmpty(base, duplicate, 'address');
    this.assignIfEmpty(base, duplicate, 'paymentType');
    this.assignIfEmpty(base, duplicate, 'productType');
    this.assignIfEmpty(base, duplicate, 'weight');

    // Address similarity check
    this.checkAddressConflict(base, duplicate, orderId, mergeWarnings);
  }

  assignIfEmpty(base, duplicate, field) {
    if (duplicate[field] && !base[field]) {
      base[field] = duplicate[field];
    }
  }

  assignIfEmptyArray(base, duplicate, field) {
    if (
      Array.isArray(duplicate[field]) &&
      (!Array.isArray(base[field]) || base[field].length === 0)
    ) {
      base[field] = duplicate[field];
    }
  }

  checkAddressConflict(base, duplicate, orderId, warnings) {
    if (
      duplicate.address &&
      base.address &&
      duplicate.address !== base.address
    ) {
      const similarity = this.similarityFn(base.address, duplicate.address);
      if (similarity < 0.85) {
        const warningMsg = `Order ${orderId} has conflicting addresses treated as one order; kept earliest deadline address. Base: "${base.address}" vs Duplicate: "${duplicate.address}" (similarity=${similarity.toFixed(2)})`;
        base.warnings.push(warningMsg);
        warnings.push(warningMsg);
      }
    }
  }
}
