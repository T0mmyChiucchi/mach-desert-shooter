const SVG_NS = 'http://www.w3.org/2000/svg';

export function createEnemyChip(kind: 'fighter' | 'crawler' | 'walker'): {
  chip: HTMLSpanElement;
  count: HTMLSpanElement;
} {
  const chip = document.createElement('span');
  chip.className = `wave-chip wave-chip--${kind}`;

  const badge = document.createElement('span');
  badge.className = 'wave-chip-badge';

  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('class', 'wave-chip-icon');
  const path = document.createElementNS(SVG_NS, 'path');
  if (kind === 'fighter') {
    path.setAttribute('d', 'M8 1.5 L14.5 11.5 L10 10.5 L8 14 L6 10.5 L1.5 11.5 Z');
  } else if (kind === 'crawler') {
    path.setAttribute('d', 'M3 4 L13 4 L14.5 8.5 L11.5 12.5 L4.5 12.5 L1.5 8.5 Z');
  } else {
    path.setAttribute(
      'd',
      'M4 3 L12 3 L13 7 L14.5 13.5 L12 13.5 L11 8.5 L5 8.5 L4 13.5 L1.5 13.5 L3 7 Z',
    );
  }
  path.setAttribute('fill', 'currentColor');
  svg.appendChild(path);
  badge.appendChild(svg);

  const count = document.createElement('span');
  count.className = 'wave-chip-count hud-value-mono';
  count.textContent = '0';

  chip.append(badge, count);
  return { chip, count };
}

export function createWarningTriangleSvg(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 22');
  svg.setAttribute('class', 'hud-threat-svg');

  const tri = document.createElementNS(SVG_NS, 'path');
  tri.setAttribute('d', 'M12 1.5 L22.5 20.5 L1.5 20.5 Z');
  tri.setAttribute('fill', 'rgba(255, 168, 42, 0.22)');
  tri.setAttribute('stroke', '#ffba3b');
  tri.setAttribute('stroke-width', '2');
  tri.setAttribute('stroke-linejoin', 'round');

  const bang = document.createElementNS(SVG_NS, 'path');
  bang.setAttribute('d', 'M12 7.5 L12 13.5 M12 16.5 L12 17.5');
  bang.setAttribute('stroke', '#fff3cc');
  bang.setAttribute('stroke-width', '2.2');
  bang.setAttribute('stroke-linecap', 'round');

  svg.append(tri, bang);
  return svg;
}

export function createFlashOverlay(parent: HTMLElement, modifier: string): HTMLDivElement {
  const el = document.createElement('div');
  el.className = `screen-flash screen-flash--${modifier}`;
  parent.appendChild(el);
  return el;
}

export function createHudCalloutEl(className: string, initialText: string): HTMLDivElement {
  const el = document.createElement('div');
  el.className = className;
  el.textContent = initialText;
  return el;
}

export function createThreatBanner(): {
  banner: HTMLDivElement;
  text: HTMLSpanElement;
} {
  const banner = document.createElement('div');
  banner.className = 'hud-threat-banner is-hidden';
  banner.appendChild(createWarningTriangleSvg());
  const text = document.createElement('span');
  text.className = 'hud-threat-text hud-value-mono';
  text.textContent = 'STOMP · GET CLEAR · 4.8s · 300 M';
  banner.appendChild(text);
  return { banner, text };
}

export function createScorePill(): {
  pill: HTMLDivElement;
  value: HTMLSpanElement;
} {
  const pill = document.createElement('div');
  pill.className = 'hud-score-pill';
  const tag = document.createElement('span');
  tag.className = 'hud-score-tag';
  tag.textContent = 'PTS';
  const value = document.createElement('span');
  value.className = 'hud-score-val hud-value-mono';
  value.textContent = '0';
  pill.append(tag, value);
  return { pill, value };
}

export function createTwinCannonSvg(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 28 28');
  svg.setAttribute('class', 'weapon-badge-svg weapon-badge-svg--cannon');

  const shapes = [
    'M6 5 L9.5 5 L9.5 19 L6 19 Z',
    'M18.5 5 L22 5 L22 19 L18.5 19 Z',
    'M4 17 L24 17 L21 23 L7 23 Z',
  ];
  for (let i = 0; i < shapes.length; i++) {
    const p = document.createElementNS(SVG_NS, 'path');
    p.setAttribute('d', shapes[i]);
    p.setAttribute('fill', 'currentColor');
    svg.appendChild(p);
  }
  return svg;
}

export function createHomingMissileSvg(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 28 28');
  svg.setAttribute('class', 'weapon-badge-svg weapon-badge-svg--missile');

  const body = document.createElementNS(SVG_NS, 'path');
  body.setAttribute(
    'd',
    'M14 2.5 L17.4 8.2 L17.4 13.2 L22.5 17.8 L22.5 20.8 L17.4 18.6 L17.4 21.8 L19.6 24.5 L8.4 24.5 L10.6 21.8 L10.6 18.6 L5.5 20.8 L5.5 17.8 L10.6 13.2 L10.6 8.2 Z',
  );
  body.setAttribute('fill', 'currentColor');
  svg.appendChild(body);
  return svg;
}
