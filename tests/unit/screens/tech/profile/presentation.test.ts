import { expect, it } from 'vitest';
import {
  authorizationLabel, certificateLabel, initials, localDay, modelState, validity,
} from '../../../../../src/screens/tech/profile/presentation';

it('labels permits and manufacturer authorizations', () => {
  expect(certificateLabel({ kind: 'electrical', grade: 'E' })).toBe('SEP E');
  expect(certificateLabel({ kind: 'f_gas', grade: null })).toBe('F-gas');
  expect(authorizationLabel({ manufacturer: 'Tavmelby', family: 'heat_pump', level: 'installer_service' })).toBe('Tavmelby heat pump · Service');
});

it('tells valid, expiring and expired permits apart, inclusive of the last day', () => {
  expect(validity('2030-02-28', '2026-11-28')).toEqual({ tone: 'success', text: '2030', expired: false });
  expect(validity('2026-12-12', '2026-11-28')).toEqual({ tone: 'attention', text: '14 d left', expired: false });
  expect(validity('2026-11-28', '2026-11-28')).toEqual({ tone: 'attention', text: '0 d left', expired: false });
  expect(validity('2026-11-27', '2026-11-28')).toEqual({ tone: 'danger', text: 'Expired', expired: true });
  expect(validity(null, '2026-11-28').expired).toBe(false);
});

it('names every local model state and the unknown one', () => {
  expect(modelState('available').text).toBe('Available');
  expect(modelState('downloading').text).toBe('Downloading');
  expect(modelState('downloadable').text).toBe('Not downloaded');
  expect(modelState('unavailable').text).toBe('Unavailable');
  expect(modelState(null).text).toBe('Checking');
});

it('derives initials and the local day', () => {
  expect(initials('  Sam   Rivera ')).toBe('SR');
  expect(localDay(new Date(2026, 0, 5, 23, 30))).toBe('2026-01-05');
});
