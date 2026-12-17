// Update 65: governorates -> the shop's delivery areas (zones). SERVER copy.
//
// The customer's browser sends the governorate it chose; the SERVER works out the
// area and its price from it. A browser that sends a governorate and then a
// cheaper area gets the area that belongs to the governorate.
//
// IMPORTANT: GOVERNORATES and ZONE_SLOTS must match src/utils/governorates.js
// (a test checks that they are identical).

export const GOVERNORATES = [
  { key: 'cairo', en: 'Cairo', ar: 'القاهرة', slot: 'cairo-giza' },
  { key: 'giza', en: 'Giza', ar: 'الجيزة', slot: 'cairo-giza' },
  { key: 'qalyubia', en: 'Qalyubia', ar: 'القليوبية', slot: 'delta-canal' },
  { key: 'alexandria', en: 'Alexandria', ar: 'الإسكندرية', slot: 'alexandria' },
  { key: 'beheira', en: 'Beheira', ar: 'البحيرة', slot: 'delta-canal' },
  { key: 'matrouh', en: 'Matrouh', ar: 'مطروح', slot: 'coast' },
  { key: 'damietta', en: 'Damietta', ar: 'دمياط', slot: 'delta-canal' },
  { key: 'dakahlia', en: 'Dakahlia', ar: 'الدقهلية', slot: 'delta-canal' },
  { key: 'gharbia', en: 'Gharbia', ar: 'الغربية', slot: 'delta-canal' },
  { key: 'kafr-el-sheikh', en: 'Kafr El Sheikh', ar: 'كفر الشيخ', slot: 'delta-canal' },
  { key: 'monufia', en: 'Monufia', ar: 'المنوفية', slot: 'delta-canal' },
  { key: 'sharqia', en: 'Sharqia', ar: 'الشرقية', slot: 'delta-canal' },
  { key: 'port-said', en: 'Port Said', ar: 'بورسعيد', slot: 'delta-canal' },
  { key: 'ismailia', en: 'Ismailia', ar: 'الإسماعيلية', slot: 'delta-canal' },
  { key: 'suez', en: 'Suez', ar: 'السويس', slot: 'delta-canal' },
  { key: 'north-sinai', en: 'North Sinai', ar: 'شمال سيناء', slot: 'coast' },
  { key: 'south-sinai', en: 'South Sinai', ar: 'جنوب سيناء', slot: 'coast' },
  { key: 'beni-suef', en: 'Beni Suef', ar: 'بني سويف', slot: 'upper-egypt' },
  { key: 'fayoum', en: 'Fayoum', ar: 'الفيوم', slot: 'upper-egypt' },
  { key: 'minya', en: 'Minya', ar: 'المنيا', slot: 'upper-egypt' },
  { key: 'asyut', en: 'Asyut', ar: 'أسيوط', slot: 'upper-egypt' },
  { key: 'sohag', en: 'Sohag', ar: 'سوهاج', slot: 'upper-egypt' },
  { key: 'qena', en: 'Qena', ar: 'قنا', slot: 'upper-south' },
  { key: 'luxor', en: 'Luxor', ar: 'الأقصر', slot: 'upper-south' },
  { key: 'aswan', en: 'Aswan', ar: 'أسوان', slot: 'upper-south' },
  { key: 'red-sea', en: 'Red Sea', ar: 'البحر الأحمر', slot: 'coast' },
  { key: 'new-valley', en: 'New Valley', ar: 'الوادي الجديد', slot: 'upper-egypt' },
];

export const GOVERNORATE_KEYS = GOVERNORATES.map((g) => g.key);

// These ids are only a FALLBACK for the shop's existing zones: they let an area that was saved
// before update 65 still get its governorates, so the checkout works before the shop touches
// anything. The governorate -> zone mapping is written into the tenant settings the first time
// Admin > Settings > Shipping is saved (each zone then carries its own `governorates` list,
// which wins over these ids). After that save, this id list can be dropped (the word matching
// below stays for areas that carry no list of their own).
export const ZONE_SLOTS = [
  { slot: 'cairo-giza', ids: ['zsdz54t'], words: ['cairo', 'giza', 'القاهرة', 'الجيزة'] },
  { slot: 'alexandria', ids: ['zgumeoj'], words: ['alexandria', 'الإسكندرية', 'الاسكندرية'] },
  { slot: 'delta-canal', ids: ['zbug6sr'], words: ['delta', 'canal', 'دلتا', 'القناة'] },
  {
    slot: 'upper-egypt',
    ids: ['zuagrf5'],
    words: ['upper egypt', 'beni suef', 'sohag', 'suhag', 'صعيد', 'بني سويف', 'سوهاج'],
  },
  { slot: 'upper-south', ids: ['zekfayp'], words: ['qena', 'luxor', 'aswan', 'الأقصر', 'أسوان', 'قنا '] },
  {
    slot: 'coast',
    ids: ['zuexhpj'],
    words: ['red sea', 'sinai', 'north coast', 'بحر الأحمر', 'سيناء', 'الساحل'],
  },
];

const governoratesOfSlot = (slot) => GOVERNORATES.filter((g) => g.slot === slot).map((g) => g.key);

const normalise = (value) => String(value || '').trim().toLowerCase();

export function governorateByKey(key) {
  const wanted = normalise(key);
  return GOVERNORATES.find((g) => g.key === wanted) || null;
}

function nameText(name) {
  if (!name) return '';
  if (typeof name === 'string') return normalise(name);
  return `${normalise(name.en)} ${normalise(name.ar)}`.trim();
}

export function zoneSlotOf(zone) {
  if (!zone) return '';
  const byId = ZONE_SLOTS.find((s) => s.ids.includes(String(zone.id || '')));
  if (byId) return byId.slot;
  const text = nameText(zone.name);
  if (!text) return '';
  let best = '';
  let bestScore = 0;
  for (const s of ZONE_SLOTS) {
    const score = s.words.filter((w) => text.includes(normalise(w))).length;
    if (score > bestScore) {
      best = s.slot;
      bestScore = score;
    }
  }
  return best;
}

export function zoneGovernorates(zone) {
  if (!zone) return [];
  if (Array.isArray(zone.governorates)) {
    return zone.governorates.map(normalise).filter((k) => GOVERNORATE_KEYS.includes(k));
  }
  const slot = zoneSlotOf(zone);
  return slot ? governoratesOfSlot(slot) : [];
}

export const activeZones = (tenant) =>
  (tenant?.shipping?.zones || []).filter((z) => z && z.active !== false);

// The shop uses governorates when at least one of its areas covers one.
export function shopUsesGovernorates(tenant) {
  return activeZones(tenant).some((z) => zoneGovernorates(z).length > 0);
}

// What the order is really charged for: the governorate decides the area.
//   - the governorate belongs to one of the shop's areas -> that area, whatever areaId was sent
//   - the shop uses governorates but this one has no area -> no area (the order is refused,
//     never quietly charged the price of the area the browser asked for)
//   - the shop does not use governorates (or the customer sent none) -> the area it sent
export function resolveDelivery(tenant, { governorate = '', zoneId = '' } = {}) {
  const zones = activeZones(tenant);
  const chosen = governorateByKey(governorate);
  if (chosen && shopUsesGovernorates(tenant)) {
    const zone = zones.find((z) => zoneGovernorates(z).includes(chosen.key));
    if (!zone) return { zoneId: '', governorate: chosen, refused: true };
    return { zoneId: zone.id, governorate: chosen, refused: false };
  }
  const zone = zones.find((z) => z.id === zoneId) || null;
  const covered = zone ? zoneGovernorates(zone) : [];
  // one governorate, one area: it is known even when the browser did not say
  const only = covered.length === 1 ? governorateByKey(covered[0]) : null;
  return { zoneId: zone ? zone.id : zoneId, governorate: only, refused: false };
}

// The governorate as it is saved on the order: { key, en, ar } (or null).
export const governorateLabel = (gov) =>
  gov ? { key: gov.key, en: gov.en, ar: gov.ar } : null;
