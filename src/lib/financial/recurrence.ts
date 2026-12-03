export function advanceOccurrenceDate(currentDate: string, frequency: string): string {
  const date = new Date(`${currentDate}T00:00:00Z`);
  switch (frequency) {
    case 'daily':
      date.setUTCDate(date.getUTCDate() + 1);
      break;
    case 'weekly':
      date.setUTCDate(date.getUTCDate() + 7);
      break;
    case 'quarterly':
      date.setUTCMonth(date.getUTCMonth() + 3);
      break;
    case 'yearly':
      date.setUTCFullYear(date.getUTCFullYear() + 1);
      break;
    case 'monthly':
    default:
      date.setUTCMonth(date.getUTCMonth() + 1);
      break;
  }
  return date.toISOString().slice(0, 10);
}
