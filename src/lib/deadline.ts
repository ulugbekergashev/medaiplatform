/**
 * Deadline label helpers — "MUDDAT: bugun 23:59" ko'rinishidagi chiplar uchun.
 * Eslatma: kun-oxiri klient lokal vaqtida hisoblanadi (bitta-kohorta
 * deployment uchun maqbul).
 */

const UZBEK_MONTHS = [
  'yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun',
  'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr',
];

export interface DeadlineInfo {
  label: string;
  urgent: boolean;   // bugun/ertaga — qizil urg'u
  overdue: boolean;  // muddat o'tgan
}

function startOfDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

export function deadlineInfo(dueAt: string): DeadlineInfo {
  const due = new Date(dueAt);
  const now = new Date();

  if (due.getTime() < now.getTime()) {
    return { label: "MUDDAT O'TDI", urgent: true, overdue: true };
  }

  const dayDiff = Math.round((startOfDay(due) - startOfDay(now)) / 86400000);
  if (dayDiff <= 0) return { label: 'MUDDAT: bugun 23:59', urgent: true, overdue: false };
  if (dayDiff === 1) return { label: 'MUDDAT: ertaga', urgent: true, overdue: false };

  return {
    label: `MUDDAT: ${due.getDate()}-${UZBEK_MONTHS[due.getMonth()]}`,
    urgent: false,
    overdue: false,
  };
}

/** <input type="date"> qiymatini (YYYY-MM-DD) kun-oxiri ISO satriga aylantiradi. */
export function endOfDayISO(dateValue: string): string {
  const [y, m, d] = dateValue.split('-').map(Number);
  return new Date(y, m - 1, d, 23, 59, 59).toISOString();
}
