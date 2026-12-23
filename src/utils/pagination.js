export function getPagination(query, { defaultLimit = 10, maxLimit = 50 } = {}) {
  const page = Math.max(parseInt(query.page, 10) || 1, 1);
  const limit = Math.min(Math.max(parseInt(query.limit, 10) || defaultLimit, 1), maxLimit);
  return { page, limit, skip: (page - 1) * limit };
}

export function pageResult(data, total, { page, limit }) {
  return {
    data,
    total,
    page,
    totalPages: Math.max(Math.ceil(total / limit), 1),
    limit,
  };
}
