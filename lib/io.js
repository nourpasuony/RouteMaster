import fs from 'fs';
import path from 'path';
import { normalizeWhitespace } from './utils.js';

export class IO {
  /**
   * Ensures the file exists and returns its absolute path
   */
  async getAbsolutePathOrThrow(filePath, description = 'file') {
    const absPath = path.resolve(filePath);
    try {
      await fs.promises.access(absPath, fs.constants.F_OK);
    } catch {
      throw new Error(`Missing ${description}: ${absPath}`);
    }
    return absPath;
  }

  /**
   * Reads a JSON file and returns an array
   */
  async readJsonArray(filePath, label) {
    const abs = await this.getAbsolutePathOrThrow(filePath, `${label || 'JSON'} file`);
    const rawContent = await fs.promises.readFile(abs, 'utf8');

    let data;
    try {
      data = JSON.parse(rawContent);
    } catch (e) {
      throw new Error(`Invalid JSON in ${abs}: ${e.message}`);
    }

    if (!Array.isArray(data)) {
      throw new Error(`${abs} must contain a JSON array`);
    }
    return data;
  }

  /**
   * Reads zones from a CSV file and returns a Map of raw => canonical
   */
  async readZonesCsv(filePath) {
    const abs = await this.getAbsolutePathOrThrow(filePath, 'zones CSV file');
    const rawContent = await fs.promises.readFile(abs, 'utf8');
    const lines = this.cleanCsvLines(rawContent);

    if (lines.length === 0) return new Map();

    const startIndex = lines[0].toLowerCase().startsWith('raw,') ? 1 : 0;
    const mapping = new Map();

    for (let i = startIndex; i < lines.length; i++) {
      const match = lines[i].match(/^\s*"?([^",]*)"?\s*,\s*"?([^",]*)"?\s*$/);
      if (!match) continue;

      const rawVal = normalizeWhitespace(match[1]);
      const canonicalVal = normalizeWhitespace(match[2]);
      mapping.set(rawVal, canonicalVal);
    }

    return mapping;
  }

  /**
   * Reads a delivery log CSV and returns an array of objects
   */
  async readLogCsv(filePath) {
    const abs = await this.getAbsolutePathOrThrow(filePath, 'log CSV file');
    const rawContent = await fs.promises.readFile(abs, 'utf8');
    const lines = this.cleanCsvLines(rawContent);

    const logs = [];

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];

      // Skip header row if it matches expected columns
      if (i === 0 && /orderid\s*,\s*courierid\s*,\s*deliveredat/i.test(line)) continue;

      const parts = line.split(',');
      if (parts.length < 3) continue;

      const orderId = parts[0].trim();
      const courierId = parts[1].trim();
      const deliveredAt = parts.slice(2).join(',').trim();

      logs.push({ orderId, courierId, deliveredAt });
    }

    return logs;
  }

  /**
   * Writes an object to a JSON file
   */
  async writeJson(filePath, obj) {
    const abs = path.resolve(filePath);
    const jsonContent = JSON.stringify(obj, null, 2) + '\n';
    await fs.promises.writeFile(abs, jsonContent, 'utf8');
  }

  /**
   * Cleans raw CSV content into trimmed non-empty lines
   */
  cleanCsvLines(content) {
    return content
      .split(/\r?\n/)
      .map(line => line.trim())
      .filter(Boolean);
  }
}
