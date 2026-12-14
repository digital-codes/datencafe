import { describe, it, expect } from 'vitest';
import nodeTypes from '@/assets/nodes/nodeTypes.json';

// the catalog typing contract (change geo-bridge-nodes): one output type per
// class (default dataframe), typed consumer ports via the `in` map; a node
// class produces exactly one output type — the invariant that lets the
// connect layer refuse mismatches from the source node alone
const defs = nodeTypes as Record<string, Record<string, any>>;

describe('node catalog typing', () => {
  it('feature collection producers declare out=featureset', () => {
    for (const name of ['loadgeo', 'geocreate', 'gpmerge']) {
      expect(defs[name]?.out, name).toBe('featureset');
    }
  });

  it('dataframe producers default to dataframe', () => {
    for (const name of ['loadcsv', 'addcols', 'joindata', 'renamecols', 'gpcopy']) {
      expect(defs[name]?.out ?? 'dataframe', name).toBe('dataframe');
    }
  });

  it('typed consumers declare their port kinds', () => {
    expect(defs.gpmerge.in).toEqual({ A: 'featureset', B: 'dataframe' });
    expect(defs.geocreate.in).toEqual({ A: 'dataframe', B: 'dataframe' });
    expect(defs.gpcopy.in).toEqual({ A: 'featureset' });
    expect(defs.pointmap.in).toEqual({ A: 'featureset' });
  });

  it('the three geo nodes are implemented processing nodes with labels', () => {
    for (const name of ['geocreate', 'gpcopy', 'gpmerge']) {
      expect(defs[name].implemented).toBe(true);
      expect(defs[name].group).toBe('processing');
      expect(defs[name].en.label).toBeTruthy();
      expect(defs[name].de.label).toBeTruthy();
      expect(defs[name].thumb).toBeTruthy();
    }
  });
});
