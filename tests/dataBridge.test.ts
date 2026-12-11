// unit tests for the node-tagged download/upload bridge (phase 05)

import { describe, it, expect } from 'vitest';
import { bridgeName, parseBridgeName } from '@/services/dataBridge';

describe('bridgeName', () => {
  it('tags downloads with the node id and keeps the extension', () => {
    expect(bridgeName('N12', 'https://example.org/data/messdaten.csv'))
      .toBe('datencafe-N12-messdaten.csv');
    expect(bridgeName('N3', 'https://example.org/ds.json'))
      .toBe('datencafe-N3-ds.json');
    expect(bridgeName('N4', 'https://example.org/f.xlsx?dl=1'))
      .toBe('datencafe-N4-f.xlsx'); // query stripped
  });

  it('falls back to a generic name for bare endpoints', () => {
    expect(bridgeName('N7', 'https://api.example.org'))
      .toBe('datencafe-N7-data');
    expect(bridgeName('N7', 'not a url'))
      .toBe('datencafe-N7-data');
  });
});

describe('parseBridgeName', () => {
  it('parses the produced convention round-trip style', () => {
    const name = bridgeName('N12', 'https://example.org/data/messdaten.csv');
    expect(parseBridgeName(name)).toEqual({ nodeId: 'N12', rest: 'messdaten.csv' });
  });

  it('rejects anything off-convention', () => {
    expect(parseBridgeName('messdaten.csv')).toBeNull();
    expect(parseBridgeName('datencafe.csv')).toBeNull();
    expect(parseBridgeName('datencafe-XYZ-a.csv')).toBeNull(); // no N\d+ node id
    expect(parseBridgeName('datencafe-N12-.csv')).toEqual({ nodeId: 'N12', rest: '.csv' });
    expect(parseBridgeName('Datencafe-N12-a.csv')).toEqual({ nodeId: 'N12', rest: 'a.csv' }); // case-tolerant
  });
});
