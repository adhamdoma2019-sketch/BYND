// The customer details a shop can ask for at checkout, and the shop's rules
// for each one (shown? required?). The shop sets these in Admin > Settings.
//
// IMPORTANT: DEFAULT_FIELD_SETTINGS must match src/utils/checkoutFields.js
// (a test checks that they are identical).

// Update 65: the typed "City / Governorate" box is off by default (the customer picks a
// governorate instead), and a shop that has not saved its form since then gets that default
// once. The box stays in the code: the shop can switch it back on whenever it wants.
export const FIELDS_VERSION = 2;

import { OrderError } from './errors.js';
import { checkPhone, checkEmail, checkField } from './contactChecks.js';

export const FIELD_LIMITS = {
  name: 100,
  phone: 30,
  email: 100,
  country: 60,
  city: 80,
  area: 80,
  street: 200,
  building: 40,
  floor: 20,
  apartment: 20,
  landmark: 120,
  notes: 500,
};
export const FIELD_KEYS = Object.keys(FIELD_LIMITS);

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

// Name and phone can never be switched off: we can't deliver without them.
const LOCKED = ['name', 'phone'];
// Floor and apartment are never compulsory (villas, ground floors, shops have neither).
const NEVER_REQUIRED = ['floor', 'apartment'];

export function resolveFieldSettings(saved, version) {
  const result = {};
  const stale = !(Number(version) >= FIELDS_VERSION);
  for (const key of FIELD_KEYS) {
    const base = DEFAULT_FIELD_SETTINGS[key];
    const mine = (stale && key === 'city' ? {} : saved?.[key]) || {};
    const show = typeof mine.show === 'boolean' ? mine.show : base.show;
    const required = typeof mine.required === 'boolean' ? mine.required : base.required;
    result[key] = LOCKED.includes(key)
      ? { show: true, required: true }
      : { show, required: show && required && !NEVER_REQUIRED.includes(key) };
  }
  return result;
}

function cleanText(value, max) {
  return String(value ?? '').trim().slice(0, max);
}

// Trims and limits the length of everything the browser sent.
export function cleanCustomerInput(raw) {
  const out = {};
  for (const key of FIELD_KEYS) out[key] = cleanText(raw?.[key], FIELD_LIMITS[key]);
  return out;
}

// Applies the SHOP'S rules to what the customer entered.
// Hidden fields are dropped, required fields must be filled.
export function applyCustomerRules(customer, tenant) {
  const settings = resolveFieldSettings(tenant?.checkout?.fields, tenant?.checkout?.fieldsVersion);

  if (customer.name.length < 2 || !checkField('name', customer.name).ok) {
    throw new OrderError(400, 'BAD_NAME', 'Please enter your name.');
  }
  // Egyptian shops need a real Egyptian mobile number (any way of writing it);
  // it is saved in one standard form (01012345678). Other countries: simple check.
  const phone = checkPhone(customer.phone, tenant?.defaultCountryCode || '20');
  if (!phone.ok) {
    throw new OrderError(400, 'BAD_PHONE', 'Please enter a valid phone number.');
  }

  const out = {};
  for (const key of FIELD_KEYS) {
    if (!settings[key].show) continue;
    const value = customer[key];
    if (settings[key].required && !value) {
      throw new OrderError(400, 'BAD_FIELD', `Please fill in: ${key}`, { field: key });
    }
    if (value) {
      // Does the text look like a real name / city / street ...? (letters, no symbols, no "aaaa")
      const format = checkField(key, value);
      if (!format.ok) {
        throw new OrderError(400, 'BAD_FIELD_FORMAT', `Please check: ${key}`, { field: key });
      }
      out[key] = format.value;
    }
  }

  out.phone = phone.value;
  if (out.email) {
    const email = checkEmail(out.email);
    if (!email.ok) throw new OrderError(400, 'BAD_EMAIL', 'Please enter a valid email address.');
    out.email = email.value;
  }

  // One readable line for lists and printing (the parts are kept too).
  out.address = [out.street, out.building, out.area, out.city, out.country]
    .filter(Boolean)
    .join(', ');
  return out;
}

// ---------------------------------------------------------------------------
// CUSTOM FIELDS: extra questions the shop adds itself (gift message, preferred
// delivery time, ...). Defined in the shop's settings as:
//   { id, label:{en,ar}, type, options:[{id,en,ar}], required, active }
// IMPORTANT: CUSTOM_FIELD_TYPES must match src/utils/checkoutFields.js.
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

// Keeps only simple answers (text or tick-box) from the browser.
export function cleanCustomInput(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [key, value] of Object.entries(raw).slice(0, 30)) {
    if (key.length > 30) continue;
    if (typeof value === 'boolean') out[key] = value;
    else if (typeof value === 'string') out[key] = value.trim().slice(0, 500);
  }
  return out;
}

function isRealDate(text) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const d = new Date(text + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === text;
}

// Checks the answers against the shop's custom field definitions.
// Returns the list saved inside the order:  [{ id, label, type, value }]
export function applyCustomFields(answers, tenant) {
  const definitions = (tenant?.checkout?.customFields || [])
    .filter((f) => f && f.active !== false && CUSTOM_FIELD_TYPES.includes(f.type))
    .slice(0, MAX_CUSTOM_FIELDS);

  const result = [];
  for (const def of definitions) {
    const label = def.label || { en: def.id, ar: def.id };
    const fail = () =>
      new OrderError(400, 'BAD_FIELD', `Please fill in: ${label.en}`, { customLabel: label });
    const raw = answers?.[def.id];

    if (def.type === 'checkbox') {
      if (raw === true) result.push({ id: def.id, label, type: def.type, value: true });
      else if (def.required) throw fail();
      continue;
    }

    const text = typeof raw === 'string' ? raw.trim() : '';
    if (!text) {
      if (def.required) throw fail();
      continue;
    }

    let value = text;
    if (def.type === 'text') value = text.slice(0, 200);
    else if (def.type === 'textarea') value = text.slice(0, 500);
    else if (def.type === 'number') {
      if (!/^-?\d+(\.\d+)?$/.test(text) || text.length > 20) throw fail();
    } else if (def.type === 'email') {
      const email = checkEmail(text);
      if (!email.ok) throw fail();
      value = email.value;
    } else if (def.type === 'phone') {
      const phone = checkPhone(text, tenant?.defaultCountryCode || '20');
      if (!phone.ok) throw fail();
      value = phone.value;
    } else if (def.type === 'date') {
      if (!isRealDate(text)) throw fail();
    } else if (def.type === 'select') {
      // The browser sends the chosen option's id; we save the option's words.
      const option = (def.options || []).find((o) => o.id === text);
      if (!option) throw fail();
      value = { en: option.en, ar: option.ar || option.en };
    }
    result.push({ id: def.id, label, type: def.type, value });
  }
  return result;
}
