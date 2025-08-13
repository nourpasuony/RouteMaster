import {
  parseDateTimeLocal,
  formatDateTimeLocal,
  normalizeOrderId,
  normalizeCourierId,
  tokenizeZoneHint,
  canonicalToken
} from './utils.js';

export class Normalizer {
  constructor(zonesMap) {
    this.zonesRawToCanonical = new Map();
    this.canonicalIndex = new Map();
    if (zonesMap) {
      this.buildZoneIndexes(zonesMap);
    }
  }

  setZonesMap(zonesMap) {
    if (!(zonesMap instanceof Map)) {
      zonesMap = new Map(Object.entries(zonesMap || {}));
    }
    this.zonesRawToCanonical.clear();
    this.canonicalIndex.clear();
    this.buildZoneIndexes(zonesMap);
  }

  buildZoneIndexes(zonesMap) {
    for (const [raw, canonical] of zonesMap.entries()) {
      const rawTrim = String(raw || '').trim();
      const canTrim = String(canonical || '').trim();
      if (!rawTrim || !canTrim) continue;

      this.zonesRawToCanonical.set(rawTrim, canTrim);

      const rawKey = canonicalToken(rawTrim);
      if (rawKey) this.canonicalIndex.set(rawKey, canTrim);

      const canKey = canonicalToken(canTrim);
      if (canKey) this.canonicalIndex.set(canKey, canTrim);
    }
  }

  fallbackZoneSynonym(raw) {
    const key = canonicalToken(raw);
    if (['6 oct', '6th of oct', '6 october'].includes(key)) {
      return this.canonicalIndex.get('6th of october') || '6th of October';
    }
    return null;
  }

  canonicalizeZoneOrCity(input) {
    if (!input) return { value: '', recognized: false };

    const raw = String(input).trim();

    if (this.zonesRawToCanonical.has(raw)) {
      return { value: this.zonesRawToCanonical.get(raw), recognized: true };
    }

    const key = canonicalToken(raw);
    if (this.canonicalIndex.has(key)) {
      return { value: this.canonicalIndex.get(key), recognized: true };
    }

    const synonym = this.fallbackZoneSynonym(raw);
    if (synonym) return { value: synonym, recognized: true };

    return { value: raw, recognized: false };
  }

  canonicalizeZoneHint(input) {
    const tokens = tokenizeZoneHint(input);
    const results = tokens.map(token => this.canonicalizeZoneOrCity(token));
    const allRecognized = results.every(r => r.recognized);

    return {
      value: results.map(r => r.value).join(' - '),
      tokens: results.map(r => r.value).filter(Boolean),
      recognized: allRecognized
    };
  }

  normalizePaymentType(input) {
    return String(input || '').trim().toLowerCase() === 'cod' ? 'COD' : 'Prepaid';
  }

  normalizeProductType(input) {
    return String(input || '').trim().toLowerCase();
  }

  normalizeWeight(input) {
    if (typeof input === 'number' && isFinite(input)) return input;
    if (typeof input === 'string') {
      const num = Number(input.trim());
      if (isFinite(num)) return num;
    }
    return 0;
  }

  normalizeOrderRaw(order, index) {
    const warnings = [];

    const orderId = normalizeOrderId(order.orderId);
    if (!orderId) warnings.push(`Order at index ${index} has empty/invalid orderId`);

    const city = this.canonicalizeZoneOrCity(order.city);
    if (!city.recognized && order.city) {
      warnings.push(`City not recognized via zones.csv: "${order.city}"`);
    }

    const zone = this.canonicalizeZoneHint(order.zoneHint);
    if (!zone.recognized && order.zoneHint) {
      warnings.push(`zoneHint not fully recognized via zones.csv: "${order.zoneHint}"`);
    }

    const deadlineDate = parseDateTimeLocal(order.deadline);
    if (!deadlineDate) warnings.push(`Unparseable deadline: "${order.deadline}"`);

    return {
      orderId,
      city: city.value,
      zoneHint: zone.value,
      zoneTokens: zone.tokens,
      address: String(order.address || '').trim(),
      paymentType: this.normalizePaymentType(order.paymentType),
      productType: this.normalizeProductType(order.productType),
      weight: this.normalizeWeight(order.weight),
      deadline: deadlineDate ? formatDateTimeLocal(deadlineDate) : '',
      deadlineTs: deadlineDate ? deadlineDate.getTime() : Number.MAX_SAFE_INTEGER,
      warnings
    };
  }

  normalizeCourier(courier) {
    const zonesCovered = Array.isArray(courier.zonesCovered)
      ? courier.zonesCovered.map(z => this.canonicalizeZoneOrCity(z).value).filter(Boolean)
      : [];

    const exclusions = Array.isArray(courier.exclusions)
      ? courier.exclusions.map(x => String(x || '').trim().toLowerCase())
      : [];

    return {
      courierId: normalizeCourierId(courier.courierId),
      zonesCovered: Array.from(new Set(zonesCovered)),
      acceptsCOD: Boolean(courier.acceptsCOD),
      exclusions,
      dailyCapacity: Number(courier.dailyCapacity) || 0,
      priority: Number(courier.priority) || Number.MAX_SAFE_INTEGER
    };
  }
}
