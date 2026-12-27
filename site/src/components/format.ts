const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Formats a date that may be a year, a year and month, or a full date. */
export function formatDate(date: string): string {
  const [year, month, day] = date.split('-');
  if (!month) return year ?? '';
  const name = months[Number(month) - 1];
  return day ? `${name} ${Number(day)}, ${year}` : `${name} ${year}`;
}

export function formatRange(start: string, end: string, current: boolean): string {
  const last = current ? 'Present' : formatDate(end);
  return [formatDate(start), last].filter(Boolean).filter((part, i, all) => part !== all[i - 1]).join(' – ');
}
