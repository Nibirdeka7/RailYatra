import { describe, expect, it } from 'vitest';
import { resolveStationAliasCode } from '../../src/modules/search/stationAliases.js';

describe('resolveStationAliasCode', () => {
  it('resolves common typos and legacy Indian city names', () => {
    expect(resolveStationAliasCode('banglore')).toBe('SBC');
    expect(resolveStationAliasCode('Bangalore')).toBe('SBC');
    expect(resolveStationAliasCode('bengaluru')).toBe('SBC');
    expect(resolveStationAliasCode('blr')).toBe('SBC');
    expect(resolveStationAliasCode('dehli')).toBe('NDLS');
    expect(resolveStationAliasCode('Delhi')).toBe('NDLS');
    expect(resolveStationAliasCode('bombay')).toBe('BCT');
    expect(resolveStationAliasCode('calcutta')).toBe('HWH');
    expect(resolveStationAliasCode('howra')).toBe('HWH');
    expect(resolveStationAliasCode('madras')).toBe('MAS');
    expect(resolveStationAliasCode('chenai')).toBe('MAS');
    expect(resolveStationAliasCode('allahabad')).toBe('PRYJ');
    expect(resolveStationAliasCode('banaras')).toBe('BSB');
    expect(resolveStationAliasCode('kashi')).toBe('BSB');
    expect(resolveStationAliasCode('gauhati')).toBe('GHY');
    expect(resolveStationAliasCode('guwhati')).toBe('GHY');
    expect(resolveStationAliasCode('trivandrum')).toBe('TVC');
  });

  it('does not falsely alias unrelated station names or codes', () => {
    expect(resolveStationAliasCode('HYB')).toBeNull();
    expect(resolveStationAliasCode('unknownplace')).toBeNull();
    expect(resolveStationAliasCode('   ')).toBeNull();
  });
});
