// Update 82: the five order cards filter the list of orders below. "In progress" is the same group the card counts.
export const STATUS_FILTERS = {
  pending: ['pending'],
  inProgress: ['confirmed', 'processing', 'shipped'],
  delivered: ['delivered'],
  cancelled: ['cancelled'],
  returned: ['returned'],
};
export const FILTERED_LIST_LIMIT = 20;
export function filterOrders(orders, filterKey, limit = FILTERED_LIST_LIMIT) {
  const statuses = STATUS_FILTERS[filterKey];
  if (!statuses) return { list: [], total: 0 };
  const created = (o) => (o.createdAt?.seconds ? o.createdAt.seconds : 0);
  const all = (Array.isArray(orders) ? orders : []).filter((o) => statuses.includes(o.status)).sort((a, b) => created(b) - created(a));
  return { list: all.slice(0, limit), total: all.length };
}

