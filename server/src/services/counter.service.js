import Counter from '../models/Counter.js';

export async function nextSequence(key, { width = 4, session = null } = {}) {
  const counter = await Counter.findOneAndUpdate(
    { key },
    { $inc: { value: 1 } },
    { upsert: true, new: true, setDefaultsOnInsert: true, session },
  );
  return String(counter.value).padStart(width, '0');
}

export async function nextNumber(key, prefix, options = {}) {
  const sequence = await nextSequence(key, options);
  return `${prefix}${sequence}`;
}
