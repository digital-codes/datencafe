// unit tests for the pipelineGraph mapping layer: node visuals, placement
// and the design-JSON flow compat shim (legacy cytoscape shapes round-trip)

import { describe, it, expect } from 'vitest';
import {
  cytToPipesShape,
  pipesToCytShape,
  nodeVisuals,
  centrePlacement,
  readFlow,
  writeFlow,
  portsMap,
  edgeTypeString,
  nextEdgeLabel,
  peekDataFor,
  type FlowNodeData,
  type FlowEdgeData,
} from '@/services/pipelineGraph';

// ---------------------------------------------------------------------------
// shape vocabulary

describe('shape vocabulary', () => {
  it('maps cytoscape shapes to dataPipes shapes', () => {
    expect(cytToPipesShape('rectangle')).toBe('rect');
    expect(cytToPipesShape('roundrectangle')).toBe('roundrect');
    expect(cytToPipesShape('round-octagon')).toBe('octagon');
    expect(cytToPipesShape('ellipse')).toBe('circle');
    expect(cytToPipesShape('star')).toBe('star');
    expect(cytToPipesShape('nan-unknown')).toBe('circle');
  });

  it('maps dataPipes shapes back to the cytoscape vocabulary', () => {
    expect(pipesToCytShape('rect')).toBe('rectangle');
    expect(pipesToCytShape('square')).toBe('rectangle');
    expect(pipesToCytShape('roundrect')).toBe('roundrectangle');
    expect(pipesToCytShape('octagon')).toBe('round-octagon');
    expect(pipesToCytShape('circle')).toBe('ellipse');
  });
});

// ---------------------------------------------------------------------------
// node visuals

describe('nodeVisuals', () => {
  it('charts and tables are green rectangles', () => {
    expect(nodeVisuals('chart')).toEqual({ shp: 'rectangle', pipes: 'rect', border: '#0f0', size: 30 });
    expect(nodeVisuals('table')).toEqual({ shp: 'rectangle', pipes: 'rect', border: '#0f0', size: 30 });
  });

  it('proc nodes are black roundrectangles', () => {
    expect(nodeVisuals('proc')).toEqual({ shp: 'roundrectangle', pipes: 'roundrect', border: '#000', size: 30 });
  });

  it('input and gen nodes are blue octagons', () => {
    expect(nodeVisuals('input')).toEqual({ shp: 'round-octagon', pipes: 'octagon', border: '#00f', size: 30 });
    expect(nodeVisuals('gen')).toEqual({ shp: 'round-octagon', pipes: 'octagon', border: '#00f', size: 30 });
  });

  it('everything else is a red circle', () => {
    expect(nodeVisuals('map')).toEqual({ shp: 'ellipse', pipes: 'circle', border: '#f00', size: 30 });
    expect(nodeVisuals('output')).toEqual({ shp: 'ellipse', pipes: 'circle', border: '#f00', size: 30 });
  });
});

// ---------------------------------------------------------------------------

describe('centrePlacement', () => {
  it('places into the extent centre with the stagger step', () => {
    const extent = { x1: 0, y1: 0, w: 200, h: 100 };
    expect(centrePlacement(extent, 0)).toEqual({ x: 100, y: 50 });
    expect(centrePlacement(extent, 3)).toEqual({ x: 115, y: 65 });
    // negative extent (old-style viewport) works the same way
    expect(centrePlacement({ x1: -500, y1: -250, w: 1000, h: 500 }, 1))
      .toEqual({ x: 5, y: 5 });
  });
});

// ---------------------------------------------------------------------------
// design-JSON round-trip

// a node/edge pair in exactly the structure WorkFlow used to export via
// cy.value.json() (cytoscape vocabulary, instance/type payloads)
const legacyFlow = {
  layout: { name: 'preset' },
  style: [],
  data: {},
  zoomingEnabled: true,
  zoom: 1,
  pan: { x: 0, y: 0 },
  elements: [
    {
      group: 'nodes',
      data: {
        id: 'N1',
        name: 'N1',
        ports: { A: false },
        instance: { id: 'N1', name: 'N1', type: 'gen', display: 0 },
        type: { name: 'randomgen', shp: 'round-octagon', bd: '#00f', img: "url('/img/widgets/RandomGen.png')" },
      },
      position: { x: 10.4, y: 20.36 },
    },
    {
      group: 'nodes',
      data: {
        id: 'N2',
        name: 'N2',
        ports: { A: true },
        instance: { id: 'N2', name: 'N2', type: 'chart', display: 1 },
        type: { name: 'lineplot', shp: 'rectangle', bd: '#0f0', img: "url('/img/widgets/LinePlot.png')" },
      },
      position: { x: 200, y: 20.35 },
    },
    {
      group: 'edges',
      data: { id: 'E1', source: 'N1', target: 'N2', port: 'A', type: 'e1-A' },
    },
  ],
};

describe('readFlow', () => {
  it('reads nodes and edges from a legacy cytoscape dump', () => {
    const { nodes, edges } = readFlow(legacyFlow);
    expect(nodes).toEqual([
      { id: 'N1', x: 10.4, y: 20.36, shape: 'circle', label: 'N1' },
      { id: 'N2', x: 200, y: 20.35, shape: 'circle', label: 'N2' },
    ]);
    expect(edges).toEqual([{ id: 'E1', from: 'N1', to: 'N2', toPort: 'A', label: 'e1-A' }]);
  });

  it('accepts the grouped elements form and bare arrays', () => {
    const grouped = { elements: { nodes: legacyFlow.elements.filter(e => e.group === 'nodes'), edges: legacyFlow.elements.filter(e => e.group === 'edges') } };
    expect(readFlow(grouped).nodes.length).toBe(2);
    expect(readFlow(legacyFlow.elements).edges.length).toBe(1);
    expect(() => readFlow({})).toThrow();
    expect(() => readFlow(null)).toThrow();
  });
});

describe('portsMap', () => {
  it('derives the occupancy map from the graph edges', () => {
    const edges = [
      { to: 'N2', toPort: 'A' },
      { to: 'other', toPort: 'A' },
    ];
    expect(portsMap(['A', 'B'], 'N2', edges)).toEqual({ A: true, B: false });
    expect(portsMap(['A'], 'N1', edges)).toEqual({ A: false });
    expect(portsMap([], 'N1', edges)).toEqual({});
  });
});

describe('writeFlow', () => {
  const nodes: FlowNodeData[] = [
    {
      id: 'N2', name: 'N2', ports: { A: true },
      instance: { id: 'N2', name: 'N2', type: 'chart', display: 1 },
      typeName: 'lineplot', shp: 'rectangle', border: '#0f0',
      icon: '/img/widgets/LinePlot.png', x: 200, y: 20.35,
    },
    {
      id: 'N10', name: 'N10', ports: {},
      instance: { id: 'N10', name: 'N10', type: 'gen', display: 0 },
      typeName: 'randomgen', shp: 'round-octagon', border: '#00f',
      icon: '/img/widgets/RandomGen.png', x: 10.4, y: 20.36,
    },
  ];
  const edges: FlowEdgeData[] = [
    { id: 'E-2', source: 'N2', target: 'N10', port: 'A', type: 'e1-A' },
    { id: 'E-10', source: 'N10', target: 'N2', port: 'A', type: 'e1-A' },
  ];

  it('exports the same vocabulary the old code wrote', () => {
    const flow = writeFlow(nodes, edges);
    const n = flow.elements[0] as any;
    expect(n.data.id).toBe('N2'); // numeric id sort puts N2 before N10
    expect(n.data.type).toEqual({
      name: 'lineplot', shp: 'rectangle', bd: '#0f0', img: "url('/img/widgets/LinePlot.png')",
    });
    expect(n.position).toEqual({ x: 200, y: 20.4 }); // rounded
    const e = flow.elements[3] as any;
    expect(e.data).toEqual({ id: 'E-10', source: 'N10', target: 'N2', port: 'A', type: 'e1-A' });
    expect('position' in e).toBe(false);
  });

  it('is deterministic: same graph, byte-identical export', () => {
    expect(JSON.stringify(writeFlow(nodes, edges)))
      .toBe(JSON.stringify(writeFlow([...nodes].reverse(), [...edges].reverse())));
  });

  it('round-trips through readFlow (positions, edges, ports)', () => {
    const flow = writeFlow(nodes, edges);
    const { nodes: back, edges: backE } = readFlow(flow);
    expect(back.map(n => n.id)).toEqual(['N2', 'N10']);
    expect(back[0].x).toBe(200);
    expect(back[1].y).toBe(20.4);
    expect(backE).toEqual([
      { id: 'E-2', from: 'N2', to: 'N10', toPort: 'A', label: 'e1-A' },
      { id: 'E-10', from: 'N10', to: 'N2', toPort: 'A', label: 'e1-A' },
    ]);
    expect(portsMap(['A', 'B'], 'N2', backE)).toEqual({ A: true, B: false });
  });
});

describe('edgeTypeString', () => {
  it('keeps the old "e1-<port>" form', () => {
    expect(edgeTypeString('A')).toBe('e1-A');
  });
});

// ---------------------------------------------------------------------------
// edge label numbering (change agent-smallmodel-tuning: the REAL edge number)

describe('nextEdgeLabel (canvas edge id ordinal, not a hardcoded e1)', () => {
  it('numbers edges by the ordinal the canvas will assign (id E-<idx> logic)', () => {
    expect(nextEdgeLabel([], 'A')).toBe('e1-A');
    expect(nextEdgeLabel([{ id: 'E-1', label: 'e1-A' }], 'B')).toBe('e2-B');
    expect(nextEdgeLabel([{ id: 'E-1', label: 'e1-A' }, { id: 'E-2', label: 'e2-A' }], 'A')).toBe('e3-A');
  });

  it('restored counters give the id-consistent number after removals', () => {
    // lib restore: edgeIdx = max(suffixNumber(ids), count) -> after removing e2, the next edge is still E-3
    expect(nextEdgeLabel([{ id: 'E-1', label: 'e1-A' }, { id: 'E-3', label: 'e3-A' }], 'A')).toBe('e4-A');
  });

  it('keeps the documented numeric suffix on label drift', () => {
    // label drifted ahead of the id counter: the next ordinal's label is taken
    expect(nextEdgeLabel([{ id: 'E-5', label: 'e6-A' }], 'A')).toBe('e6-A.2');
    expect(nextEdgeLabel([{ id: 'E-1', label: 'e1-A' }, { id: 'E-2', label: 'e2-A' }], 'B')).toBe('e3-B');
  });
});

// ---------------------------------------------------------------------------
// peek preview seam (source node / edge -> bounded provider item)

describe('peekDataFor (read-only preview seam)', () => {
  const preview = (nodeId?: string) =>
    nodeId === 'src' || nodeId === undefined
      ? [{ id: 'src', columns: ['Stadtteil', 'Jahr'], rows: [{ Stadtteil: 'A', Jahr: 2014 }] }]
      : [];

  it('a source node peeks at its own provider item', () => {
    expect(peekDataFor(preview, { nodeId: 'src' })?.rows.length).toBe(1);
  });

  it('an edge peeks at the item of the node it leads FROM (the data the wire carries)', () => {
    expect(peekDataFor(preview, { edgeFrom: 'src' })?.columns).toEqual(['Stadtteil', 'Jahr']);
  });

  it('missing data is honest (null, no fabricated table)', () => {
    expect(peekDataFor(preview, { nodeId: 'ghost' })).toBeNull();
    expect(peekDataFor(preview, null)).toBeNull();
  });
});
