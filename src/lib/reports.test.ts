import { describe, expect, it } from 'vitest';

import { endOfDayParam, localDateString, reportAverage, reportErrorMessage, reportRows } from './reports';

describe('reportRows', () => {
  it("reads Report4's object form and leaves out the average", () => {
    const report = {
      0: { Techniker: 'Anna', Note: 5 },
      1: { Techniker: 'Tim', Note: 4 },
      'average note': 4.5,
    };
    expect(reportRows(report)).toEqual([
      { Techniker: 'Anna', Note: 5 },
      { Techniker: 'Tim', Note: 4 },
    ]);
    expect(reportAverage(report)).toBe(4.5);
  });

  it('reads a plain list', () => {
    expect(reportRows([{ Techniker: 'Anna' }, null, 3])).toEqual([{ Techniker: 'Anna' }]);
    expect(reportAverage([{ Techniker: 'Anna' }])).toBeNull();
  });

  it('copes with nothing', () => {
    expect(reportRows(undefined)).toEqual([]);
    expect(reportRows('failed')).toEqual([]);
    expect(reportAverage(undefined)).toBeNull();
  });
});

describe('dates', () => {
  it('formats the local date, not the UTC one', () => {
    expect(localDateString(new Date(2026, 11, 1, 0, 0))).toBe('2026-12-01');
  });

  it('extends a bare end date to the end of that day', () => {
    expect(endOfDayParam('2026-12-31')).toBe('2026-12-31 23:59:59');
    expect(endOfDayParam('')).toBe('');
  });
});

describe('reportErrorMessage', () => {
  it('names the cause', () => {
    expect(reportErrorMessage(new Error('HTTP error! status: 403 - {"message":"Kein Zugriff"}'))).toBe(
      'Kein Zugriff auf diesen Bericht.',
    );
    expect(reportErrorMessage(new Error('HTTP error! status: 500 - Server Error'))).toContain('Fehler 500');
    expect(reportErrorMessage(new TypeError('Failed to fetch'))).toContain('Verbindung');
  });
});
