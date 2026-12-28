export const startOfDay = (input = new Date()) => {
  const date = new Date(input);
  date.setHours(0, 0, 0, 0);
  return date;
};

export const endOfDay = (input = new Date()) => {
  const date = new Date(input);
  date.setHours(23, 59, 59, 999);
  return date;
};

export const startOfMonth = (input = new Date()) => {
  const date = new Date(input);
  date.setDate(1);
  date.setHours(0, 0, 0, 0);
  return date;
};

export const addDays = (input, days) => {
  const date = new Date(input);
  date.setDate(date.getDate() + days);
  return date;
};

export const financialYearLabel = (input = new Date()) => {
  const date = new Date(input);
  const year = date.getMonth() >= 3 ? date.getFullYear() : date.getFullYear() - 1;
  return `${year}-${String((year + 1) % 100).padStart(2, '0')}`;
};

export const parseDateRange = (start, end) => {
  const from = start ? startOfDay(start) : startOfMonth();
  const to = end ? endOfDay(end) : endOfDay();
  return { from, to };
};
