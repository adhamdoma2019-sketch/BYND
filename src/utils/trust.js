// Design step 3: the small "trust strip" under the buy button. Rule 10 of the project: nothing is
// invented for a shop. An item exists only because the shop really has the fact:
//   cash   cash on delivery (the platform only takes cash on delivery today)
//   (the delivery fee used to be here: removed in update 79 on the owner's request; the fee is shown at checkout)
//   returns the shop wrote a Returns page
//   whatsapp the shop gave a WhatsApp number
// Pure function: returns a list of { id, ... } (empty list = no strip).
export function trustItems(tenant, { hasReturns = false, hasWhatsapp = false } = {}) {
  const items = [{ id: 'cash' }];
  if (hasReturns) items.push({ id: 'returns' });
  if (hasWhatsapp) items.push({ id: 'whatsapp' });
  return items;
}
