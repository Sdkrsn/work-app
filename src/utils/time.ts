/** Parses a "h:mm AM/PM" string (e.g. "9:30 AM") into minutes since midnight. Returns null if unparseable. */
export function parseTimeToMinutes(value: string): number | null {
  const match = value.trim().match(/^(\d{1,2}):(\d{2})\s*([AaPp][Mm])$/);
  if (!match) return null;
  let hours = parseInt(match[1], 10);
  const minutes = parseInt(match[2], 10);
  const period = match[3].toUpperCase();
  if (hours < 1 || hours > 12 || minutes < 0 || minutes > 59) return null;
  if (period === 'AM') {
    if (hours === 12) hours = 0;
  } else if (hours !== 12) {
    hours += 12;
  }
  return hours * 60 + minutes;
}

/** Combines a YYYY-MM-DD date string with a "h:mm AM/PM" time string into a real Date, or null if unparseable. */
export function combineDateAndTime(dateISO: string, time: string): Date | null {
  const minutes = parseTimeToMinutes(time);
  if (minutes === null) return null;
  const [y, m, d] = dateISO.split('-').map(Number);
  const date = new Date(y, m - 1, d, 0, 0, 0, 0);
  date.setMinutes(date.getMinutes() + minutes);
  return date;
}

/** Formats minutes-since-midnight (0-1439) as "h:mm AM/PM", matching the stored meeting time format. */
export function minutesToTimeString(totalMinutes: number): string {
  const normalized = ((totalMinutes % 1440) + 1440) % 1440;
  const hours24 = Math.floor(normalized / 60);
  const minutes = normalized % 60;
  const period = hours24 >= 12 ? 'PM' : 'AM';
  let hours12 = hours24 % 12;
  if (hours12 === 0) hours12 = 12;
  return `${hours12}:${String(minutes).padStart(2, '0')} ${period}`;
}

/** Extracts hours/minutes from a Date (as emitted by the native time picker) into the stored "h:mm AM/PM" format. */
export function dateToTimeString(date: Date): string {
  return minutesToTimeString(date.getHours() * 60 + date.getMinutes());
}

/** Builds a Date carrying a "h:mm AM/PM" string's hours/minutes, anchored to an arbitrary reference day, for feeding the time-wheel picker's initial value. Returns null if unparseable. */
export function timeStringToDate(time: string, base: Date = new Date()): Date | null {
  const minutes = parseTimeToMinutes(time);
  if (minutes === null) return null;
  const date = new Date(base);
  date.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
  return date;
}

/** Parses a YYYY-MM-DD string into a local Date at midnight, for feeding the calendar picker's initial value. */
export function isoToLocalDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}
