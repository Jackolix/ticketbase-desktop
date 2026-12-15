/**
 * Helpers for the Report4 / Report5 / getTopUsers responses.
 *
 * Report4 builds its rows with `array_push($report, …)` and then sets
 * `$report['average note'] = …` on the same PHP array. A PHP array with a
 * string key is no longer a list, so the JSON is an object:
 *
 *   { "0": { Techniker, … }, "1": { … }, "average note": 4.5 }
 *
 * not an array, and calling `.filter` on it crashed the Berichte view.
 */

/* eslint-disable @typescript-eslint/no-explicit-any -- report rows are
   untyped, German-keyed objects straight from the backend. */

/** The row objects of a report, whether it arrived as a list or as an object. */
export function reportRows(report: unknown): Array<Record<string, any>> {
  const values = Array.isArray(report)
    ? report
    : report && typeof report === 'object'
      ? Object.values(report)
      : [];
  return values.filter(
    (row): row is Record<string, any> => Boolean(row) && typeof row === 'object' && !Array.isArray(row),
  );
}

/** Report4's "average note", if the response carries one. */
export function reportAverage(report: unknown): number | null {
  if (!report || typeof report !== 'object' || Array.isArray(report)) return null;
  const value = Number((report as Record<string, unknown>)['average note']);
  return Number.isFinite(value) ? value : null;
}

/** "2026-12-01" in local time (toISOString would give the UTC date). */
export function localDateString(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * The reports filter `whereBetween('created_at', [start, end])`, so a bare
 * end date means midnight and drops that whole day. Send its last second.
 */
export function endOfDayParam(date: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? `${date} 23:59:59` : date;
}

/** A user-facing reason for a failed report request. */
export function reportErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const status = message.match(/status: (\d{3})/)?.[1];
  if (status === '401') return 'Die Sitzung ist abgelaufen. Bitte neu anmelden.';
  if (status === '403') return 'Kein Zugriff auf diesen Bericht.';
  if (status) return `Der Server konnte den Bericht nicht erstellen (Fehler ${status}).`;
  return 'Der Bericht konnte nicht geladen werden. Verbindung prüfen und erneut versuchen.';
}
