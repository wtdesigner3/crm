import { connectDB } from '../app/lib/config.js';
import Counter from '../models/Counter.js';

/**
 * Atomically generates the next sequential number for a given key.
 * 
 * Safe under concurrent requests via MongoDB findOneAndUpdate with $inc.
 * 
 * @param {string} key Unique counter identifier (e.g. 'quote', 'invoice')
 * @param {string} prefix Optional prefix (e.g. 'Q', 'INV')
 * @param {number} padding Number of zero-padded digits (default: 4)
 * @returns {Promise<string>} Formatted sequential code (e.g. 'Q-0001', 'INV-0001')
 */
export async function getNextSequence(key, prefix = '', padding = 4) {
  if (!key || typeof key !== 'string') {
    throw new Error('A valid string key is required for getNextSequence');
  }

  await connectDB();

  const counter = await Counter.findOneAndUpdate(
    { key: key.trim().toLowerCase() },
    { $inc: { seq: 1 } },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
  );

  const numStr = String(counter.seq).padStart(padding, '0');
  return prefix ? `${prefix}-${numStr}` : numStr;
}
