// The customer details a shop can ask for at checkout.
// Each shop decides (in Admin > Settings) which fields are SHOWN and which
// are REQUIRED. The server applies the same rules, so they can't be bypassed.
//
// IMPORTANT: DEFAULT_FIELD_SETTINGS must match api/_lib/fields.js
// (a test checks that they are identical).

// Update 65: the delivery area is a governorate list now, so the typed "City /
// Governorate" box is off by default (the customer no longer types a governorate).
// It is still there: the shop switches it back on in Admin > Settings whenever it wants.
// FIELDS_VERSION: a shop that saves its checkout form from now on keeps exactly the
// switches it sees. Shops saved before update 65 get the new default once (see
// resolveFieldSettings), so the box disappears without anyone having to hunt for it.
export const FIELDS_VERSION = 2;

// Order = order shown on the checkout form.
export const CHECKOUT_FIELDS = [
  { key: 'name', type: 'text', autoComplete: 'name', locked: true },
  { key: 'phone', type: 'tel', autoComplete: 'tel', locked: true },
  { key: 'email', type: 'email', autoComplete: 'email' },
  { key: 'country', type: 'text', autoComplete: 'country-name' },
  { key: 'city', type: 'text', autoComplete: 'address-level2' },
  { key: 'area', type: 'text', autoComplete: 'address-level3' },
  { key: 'street', type: 'text', autoComplete: 'street-address' },
  { key: 'building', type: 'text' },
  { key: 'floor', type: 'text' },
  { key: 'apartment', type: 'text' },
  { key: 'landmark', type: 'text' },
  { key: 'notes', type: 'textarea' },
];

export const NEVER_REQUIRED = ['floor', 'apartment'];

export const DEFAULT_FIELD_SETTINGS = {
  name: { show: true, required: true },
  phone: { show: true, required: true },
  email: { show: false, required: false },
  country: { show: false, required: false },
  city: { show: false, required: false },
  area: { show: true, required: false },
  street: { show: true, required: true },
  building: { show: true, required: false },
  floor: { show: false, required: false },
  apartment: { show: false, required: false },
  landmark: { show: false, required: false },
  notes: { show: true, required: false },
};

// Combines what the shop saved with the defaults.
// Name and phone are always shown and required.
// `version` = what the shop saved under checkout.fieldsVersion. A shop that has not
// saved since update 65 (older than FIELDS_VERSION) gets the new "city off" default.
export function resolveFieldSettings(saved, version) {
  const result = {};
  const stale = !(Number(version) >= FIELDS_VERSION);
  for (const { key, locked } of CHECKOUT_FIELDS) {
    const base = DEFAULT_FIELD_SETTINGS[key];
    const mine = (stale && key === 'city' ? {} : saved?.[key]) || {};
    const show = typeof mine.show === 'boolean' ? mine.show : base.show;
    const required = typeof mine.required === 'boolean' ? mine.required : base.required;
    // Floor and apartment are never compulsory (villas, ground floors, shops have neither).
    result[key] = locked ? { show: true, required: true } : { show, required: show && required && !NEVER_REQUIRED.includes(key) };
  }
  return result;
}

// ---------------------------------------------------------------------------
// CUSTOM FIELDS: extra questions the shop adds itself (gift message, preferred
// delivery time, ...). Each one is saved in the shop's settings as
//   { id, label:{en,ar}, type, options:[{id,en,ar}], required, active }
// IMPORTANT: this list of types must match api/_lib/fields.js.
// ---------------------------------------------------------------------------
export const CUSTOM_FIELD_TYPES = [
  'text',
  'textarea',
  'number',
  'email',
  'phone',
  'date',
  'select',
  'checkbox',
];
export const MAX_CUSTOM_FIELDS = 10;
export const MAX_OPTIONS = 20;

// Admin types one option per line, optionally "English | العربية".
// Turns that text into options with ids (o1, o2, ...).
export function parseOptions(text) {
  return String(text || '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, MAX_OPTIONS)
    .map((line, i) => {
      const [en, ar] = line.split('|').map((part) => part.trim());
      return { id: `o${i + 1}`, en: en || ar, ar: ar || en };
    });
}

// ...and back to text for editing.
export function optionsToText(options) {
  return (options || [])
    .map((o) => (o.ar && o.ar !== o.en ? `${o.en} | ${o.ar}` : o.en))
    .join('\n');
}
