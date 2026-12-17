// Update 65: the customer picks a GOVERNORATE, and the shop's delivery area (zone)
// and its price follow from it. Nobody can type one governorate and pick another
// area's cheaper price any more.
//
// The six areas a shop can set up (Admin > Settings > Shipping) are matched to
// governorates in this order:
//   1. what the shop ticked for that area (zone.governorates) — wins, always
//   2. the area's id (the six areas of the shop this was built for)
//   3. the area's name ("Cairo and Giza", "القاهرة والجيزة", ...)
// An area that matches none of these covers no governorate: it is offered to the
// customer by its own name, exactly as before, so it is never stranded.
//
// IMPORTANT: this list must match api/_lib/governorates.js (a test checks it).

// The 27 governorates of Egypt, in the usual order (Cairo first, the far ones last).
// slot = which of the six areas it belongs to by default.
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

// The six areas, with the ids of the shop this was built for and the words that
// recognise the same area under another id (a shop that copied the six areas).
// These ids are only a FALLBACK for the shop's existing zones: they let an area that was
// saved before update 65 still get its governorates, so the checkout works before the shop
// touches anything. The governorate -> zone mapping is written into the tenant settings the
// first time Admin > Settings > Shipping is saved (each zone then carries its own
// `governorates` list, which wins over these ids). After that save, this id list can be
// dropped (the word matching below stays for areas that carry no list of their own).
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

// The area's name in one language (used when matching, and for the admin list).
function nameText(name) {
  if (!name) return '';
  if (typeof name === 'string') return normalise(name);
  return `${normalise(name.en)} ${normalise(name.ar)}`.trim();
}

// Which of the six areas a zone is, or '' when it is none of them.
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

// The governorate keys this area covers. An empty list = the customer picks the
// area by its name (a shop that has not mapped anything yet).
export function zoneGovernorates(zone) {
  if (!zone) return [];
  if (Array.isArray(zone.governorates)) {
    return zone.governorates.map(normalise).filter((k) => GOVERNORATE_KEYS.includes(k));
  }
  const slot = zoneSlotOf(zone);
  return slot ? governoratesOfSlot(slot) : [];
}

// What the customer chooses from, built only from the areas that are switched on:
//   governorates: [{ key, name:{en,ar}, zoneId, price }]  (the governorate decides the area)
//   otherZones:   [{ id, name, price }]                    (areas with no governorates, as before)
export function deliveryChoices(zones) {
  const active = (zones || []).filter((z) => z && z.active !== false);
  const governorates = [];
  for (const g of GOVERNORATES) {
    const zone = active.find((z) => zoneGovernorates(z).includes(g.key));
    if (zone) {
      governorates.push({
        key: g.key,
        name: { en: g.en, ar: g.ar },
        zoneId: zone.id,
        price: Number(zone.price) || 0,
      });
    }
  }
  const otherZones = active
    .filter((z) => zoneGovernorates(z).length === 0)
    .map((z) => ({ id: z.id, name: z.name || {}, price: Number(z.price) || 0 }));
  return { governorates, otherZones };
}

// The areas that cover a governorate (usually one; more than one = the shop's own mistake).
export function zonesForGovernorate(zones, key) {
  const wanted = normalise(key);
  if (!wanted) return [];
  return (zones || []).filter((z) => z && z.active !== false && zoneGovernorates(z).includes(wanted));
}
