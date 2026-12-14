import { beforeEach } from 'vitest';

// jsdom test bootstrap: the app teleports ALL Vuestic popover content
// (VaDropdown default teleport, see main.ts + theme.css z-index ladder)
// into #va-popover-layer — the layer element must exist, or Vue's
// Teleport warns and the popover content never mounts.
beforeEach(() => {
  if (!document.getElementById('va-popover-layer')) {
    const layer = document.createElement('div');
    layer.id = 'va-popover-layer';
    document.body.appendChild(layer);
  }
});
