import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';

// Controller aus einer selbst gezeichneten SVG-Datei (Affinity, Figma ...).
// Die Tasten werden an ihren Ebenennamen erkannt (z. B. "A", "Linker Stick", "Dpad", "Start"),
// eingefärbt wird per CSS in der Themefarbe. Was in der Datei fehlt (z. B. Schultertasten), wird ergänzt.

const W = 1100;
const H = 470;
const BOX = { x: 262, y: 70, w: 576, h: 370 }; // Platz für den Controller zwischen den Beschriftungen

const pad = (n) => `controlify:${n}`;
const LEFT_SIDE = ['axis/left_trigger', 'button/left_shoulder', 'button/back', 'button/left_stick', 'axis/left_stick_up', 'axis/left_stick_down', 'axis/left_stick_left', 'axis/left_stick_right', 'button/dpad_up', 'button/dpad_down', 'button/dpad_left', 'button/dpad_right'];
const RIGHT_SIDE = ['axis/right_trigger', 'button/right_shoulder', 'button/start', 'button/north', 'button/west', 'button/east', 'button/south', 'button/right_stick', 'axis/right_stick_up', 'axis/right_stick_down', 'axis/right_stick_left', 'axis/right_stick_right'];

// Buchstaben der Gesichtstasten je Familie (Nintendo hat A rechts und B unten)
const LETTERS = {
  xbox: { a: 'south', b: 'east', x: 'west', y: 'north' },
  steamdeck: { a: 'south', b: 'east', x: 'west', y: 'north' },
  steamcontroller: { a: 'south', b: 'east', x: 'west', y: 'north' },
  switch: { a: 'east', b: 'south', x: 'north', y: 'west' },
  ps: { x: 'south' } // Kreuz unten
};
const NAMES = {
  south: 'south', east: 'east', west: 'west', north: 'north',
  kreuz: 'south', cross: 'south', kreis: 'east', circle: 'east', quadrat: 'west', viereck: 'west', square: 'west', dreieck: 'north', triangle: 'north',
  linkerstick: 'left_stick', leftstick: 'left_stick', ls: 'left_stick', l3: 'left_stick',
  rechterstick: 'right_stick', rightstick: 'right_stick', rs: 'right_stick', r3: 'right_stick',
  start: 'start', menu: 'start', menue: 'start', plus: 'start', options: 'start',
  select: 'back', back: 'back', view: 'back', ansicht: 'back', minus: 'back', share: 'back', create: 'back',
  lb: 'left_shoulder', l1: 'left_shoulder', l: 'left_shoulder', leftshoulder: 'left_shoulder', linkeschulter: 'left_shoulder', linkeschultertaste: 'left_shoulder',
  rb: 'right_shoulder', r1: 'right_shoulder', r: 'right_shoulder', rightshoulder: 'right_shoulder', rechteschulter: 'right_shoulder', rechteschultertaste: 'right_shoulder',
  lt: 'left_trigger', l2: 'left_trigger', zl: 'left_trigger', lefttrigger: 'left_trigger', linkertrigger: 'left_trigger',
  rt: 'right_trigger', r2: 'right_trigger', zr: 'right_trigger', righttrigger: 'right_trigger', rechtertrigger: 'right_trigger',
  dpad: 'dpad', steuerkreuz: 'dpad',
  dpadup: 'dpad_up', dpadhoch: 'dpad_up', dpadoben: 'dpad_up', steuerkreuzhoch: 'dpad_up', steuerkreuzoben: 'dpad_up',
  dpaddown: 'dpad_down', dpadrunter: 'dpad_down', dpadunten: 'dpad_down', steuerkreuzrunter: 'dpad_down', steuerkreuzunten: 'dpad_down',
  dpadleft: 'dpad_left', dpadlinks: 'dpad_left', steuerkreuzlinks: 'dpad_left',
  dpadright: 'dpad_right', dpadrechts: 'dpad_right', steuerkreuzrechts: 'dpad_right',
  body: 'body', base: 'body', gehaeuse: 'body', gehause: 'body'
};
const PREFIX = { south: 'button', east: 'button', west: 'button', north: 'button', start: 'button', back: 'button', left_shoulder: 'button', right_shoulder: 'button', left_trigger: 'axis', right_trigger: 'axis', left_stick: 'button', right_stick: 'button' };

function roleOf(id, platform) {
  const key = id.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/[^a-z0-9]/g, '');
  return (LETTERS[platform] || {})[key] || NAMES[key] || null;
}

// SVG-Text vorbereiten: Rollen als data-Attribute, eigene Farben entfernen (die kommen aus dem CSS)
function prepare(source, platform) {
  const doc = new DOMParser().parseFromString(source, 'image/svg+xml');
  const svg = doc.documentElement;
  // Gefüllte Formen (z. B. ein Logo) bleiben gefüllt, alles andere wird zur Kontur
  svg.querySelectorAll('[style]').forEach(el => {
    const style = el.getAttribute('style');
    const fill = style.match(/(?:^|;)\s*fill:\s*([^;]+)/)?.[1]?.trim();
    const opacity = Number(style.match(/fill-opacity:\s*([\d.]+)/)?.[1] ?? 1);
    if (fill && fill !== 'none' && !fill.startsWith('url(') && opacity > 0.05) el.setAttribute('data-solid', '');
    el.removeAttribute('style');
  });
  const used = new Set();
  svg.querySelectorAll('[id]').forEach(el => {
    let role = roleOf(el.getAttribute('affinity:id') || el.getAttribute('id'), platform);
    if (!role) return;
    // Gespiegelte Kopie nicht umbenannt (zweimal "L1"): die zweite ist die rechte Seite
    if (used.has(role) && /^left_/.test(role)) role = role.replace('left_', 'right_');
    else if (used.has(role) && /^right_/.test(role)) role = role.replace('right_', 'left_');
    if (used.has(role)) return;
    used.add(role);
    if (role === 'body') el.setAttribute('data-body', '');
    else el.setAttribute('data-role', role);
  });
  // Ohne Ebene "Body" gilt die erste Form ohne Namen als Gehäuse
  if (!svg.querySelector('[data-body]')) {
    // die unbenannte Form mit dem längsten Umriss
    const loose = [...svg.querySelectorAll('path')].filter(el => !el.closest('[data-role]') && !el.hasAttribute('data-solid'));
    loose.sort((a, b) => (b.getAttribute('d') || '').length - (a.getAttribute('d') || '').length)[0]?.setAttribute('data-body', '');
  }
  // Gehäuse immer ganz nach unten, egal wo es in der Ebenen-Liste steht, sonst verdeckt es die Tasten
  svg.querySelectorAll('[data-body]').forEach(body => {
    const parent = body.parentNode;
    parent.insertBefore(body, parent.firstChild);
  });
  return { viewBox: svg.getAttribute('viewBox') || '0 0 100 100', inner: svg.innerHTML };
}

function ringSegment(cx, cy, dir, r1, r2) {
  const a0 = (-135 + dir * 90 + 4) * Math.PI / 180;
  const a1 = (-45 + dir * 90 - 4) * Math.PI / 180;
  const p = (r, a) => `${(cx + r * Math.cos(a)).toFixed(1)} ${(cy + r * Math.sin(a)).toFixed(1)}`;
  return `M${p(r2, a0)} A${r2} ${r2} 0 0 1 ${p(r2, a1)} L${p(r1, a1)} A${r1} ${r1} 0 0 0 ${p(r1, a0)} Z`;
}
const DIRS = ['up', 'right', 'down', 'left'];
const OFFSET = { up: [0, -1], right: [1, 0], down: [0, 1], left: [-1, 0] };
// Beschriftung ergänzter Schultertasten und Trigger je Familie
const SHOULDER_TEXT = { xbox: ['LB', 'RB', 'LT', 'RT'], ps: ['L1', 'R1', 'L2', 'R2'], switch: ['L', 'R', 'ZL', 'ZR'], steamdeck: ['L1', 'R1', 'L2', 'R2'], steamcontroller: ['L1', 'R1', 'L2', 'R2'] };

export default function SvgPadDiagram({ source, platform, byInput, selected, onSelect, labelFor }) {
  const { viewBox, inner } = useMemo(() => prepare(source, platform), [source, platform]);
  const [vw, vh] = viewBox.split(/[\s,]+/).slice(2).map(Number);
  // Controller in den freien Platz einpassen
  const scale = Math.min(BOX.w / vw, BOX.h / vh);
  const art = { w: vw * scale, h: vh * scale };
  art.x = BOX.x + (BOX.w - art.w) / 2;
  art.y = BOX.y + (BOX.h - art.h) / 2;

  const outerRef = useRef(null);
  const artRef = useRef(null);
  const [boxes, setBoxes] = useState({}); // Rolle -> {x, y, w, h} in Koordinaten der äußeren Fläche
  const [hover, setHover] = useState(null);

  // Lage der Teile messen (auch nach Größenänderung)
  useLayoutEffect(() => {
    const measure = () => {
      const outer = outerRef.current?.getBoundingClientRect();
      if (!outer?.width) return;
      // Die Fläche wird eingepasst (meet): Maßstab und Rand links/oben herausrechnen
      const s = Math.min(outer.width / W, outer.height / H);
      const ox = (outer.width - W * s) / 2;
      const oy = (outer.height - H * s) / 2;
      const next = {};
      artRef.current.querySelectorAll('[data-role], [data-body]').forEach(el => {
        const r = el.getBoundingClientRect();
        const key = el.hasAttribute('data-body') ? 'body' : el.getAttribute('data-role');
        next[key] = { x: (r.left - outer.left - ox) / s, y: (r.top - outer.top - oy) / s, w: r.width / s, h: r.height / s };
      });
      setBoxes(next);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(outerRef.current);
    return () => ro.disconnect();
  }, [inner]);

  // Gezeichnete Tasten: Zustand als Klasse setzen
  useLayoutEffect(() => {
    artRef.current?.querySelectorAll('[data-role]').forEach(el => {
      const role = el.getAttribute('data-role');
      // Steuerkreuz und Sticks bekommen eigene Flächen (siehe extras), die Zeichnung ist nur der Rahmen
      const input = role === 'dpad' || /_stick$/.test(role) ? null : pad(`${PREFIX[role] || 'button'}/${role}`);
      el.setAttribute('class', input ? [
        'pd-hit',
        (byInput[input] || []).length ? 'used' : '',
        selected === input ? 'selected' : '',
        hover === input ? 'hl' : ''
      ].join(' ') : 'pds-shape');
      if (input) el.setAttribute('data-input', input);
    });
  });

  const center = (b) => [b.x + b.w / 2, b.y + b.h / 2];
  const body = boxes.body || { x: art.x, y: art.y, w: art.w, h: art.h };

  // Ergänzte Flächen: Stick-Richtungen, Steuerkreuz-Arme, fehlende Schultertasten und Trigger
  const extras = [];
  const anchors = {};
  ['left', 'right'].forEach(side => {
    const b = boxes[`${side}_stick`];
    if (!b) return;
    const [cx, cy] = center(b);
    // Innerhalb des gezeichneten Kreises: Mitte = Stick drücken, Ring = die vier Richtungen
    const r = Math.max(b.w, b.h) / 2 - 1.5;
    const press = pad(`button/${side}_stick`);
    extras.push({ input: press, circle: { cx, cy, r: r * 0.42 } });
    anchors[press] = [cx, cy];
    DIRS.forEach((d, i) => {
      const input = pad(`axis/${side}_stick_${d}`);
      extras.push({ input, d: ringSegment(cx, cy, i, r * 0.48, r) });
      anchors[input] = [cx + OFFSET[d][0] * r * 0.74, cy + OFFSET[d][1] * r * 0.74];
    });
  });
  DIRS.forEach(d => {
    const own = boxes[`dpad_${d}`];
    const input = pad(`button/dpad_${d}`);
    if (own) { anchors[input] = center(own); return; }
    const b = boxes.dpad;
    if (!b) return;
    // Ein einziges Steuerkreuz: in vier Arme teilen
    const [cx, cy] = center(b);
    const tw = b.w / 3;
    const th = b.h / 3;
    const [dx, dy] = OFFSET[d];
    const x = cx - tw / 2 + dx * tw;
    const y = cy - th / 2 + dy * th;
    extras.push({ input, rect: { x: x + 1, y: y + 1, w: tw - 2, h: th - 2 } });
    anchors[input] = [cx + dx * tw, cy + dy * th];
  });
  const shoulderText = SHOULDER_TEXT[platform] || SHOULDER_TEXT.xbox;
  [['left', 1], ['right', -1]].forEach(([side, dir]) => {
    const edgeX = dir === 1 ? body.x + body.w * 0.2 : body.x + body.w * 0.8;
    const pillW = Math.min(150, body.w * 0.24);
    const shoulder = pad(`button/${side}_shoulder`);
    const trigger = pad(`axis/${side}_trigger`);
    if (!boxes[`${side}_shoulder`]) {
      const rect = { x: edgeX - pillW / 2, y: body.y - 20, w: pillW, h: 16 };
      extras.push({ input: shoulder, rect, round: 8, label: shoulderText[side === 'left' ? 0 : 1] });
      anchors[shoulder] = [dir === 1 ? rect.x : rect.x + rect.w, rect.y + rect.h / 2]; // Linie an der Außenkante, nicht über der Schrift
    }
    if (!boxes[`${side}_trigger`]) {
      const rect = { x: edgeX - pillW * 0.4, y: body.y - 42, w: pillW * 0.8, h: 18 };
      extras.push({ input: trigger, rect, round: 9, label: shoulderText[side === 'left' ? 2 : 3] });
      anchors[trigger] = [dir === 1 ? rect.x : rect.x + rect.w, rect.y + rect.h / 2];
    }
  });
  Object.entries(boxes).forEach(([role, b]) => {
    if (role === 'body' || role === 'dpad' || /^dpad_/.test(role) && anchors[pad(`button/${role}`)]) return;
    const input = pad(`${PREFIX[role] || 'button'}/${role}`);
    anchors[input] ||= center(b);
  });

  const cls = (input) => `pd-hit ${(byInput[input] || []).length ? 'used' : ''} ${selected === input ? 'selected' : ''} ${hover === input ? 'hl' : ''}`;
  const events = (input) => ({ onClick: () => onSelect(selected === input ? null : input), onMouseEnter: () => setHover(input), onMouseLeave: () => setHover(null) });
  const tip = (input) => <title>{`${labelFor(input)}: ${(byInput[input] || []).map(a => a.name).join(', ') || 'frei'}`}</title>;

  // Klicks auf gezeichnete Tasten
  const onArtClick = (e) => { const input = e.target.closest?.('[data-input]')?.getAttribute('data-input'); if (input) onSelect(selected === input ? null : input); };
  const onArtOver = (e) => setHover(e.target.closest?.('[data-input]')?.getAttribute('data-input') || null);

  const callouts = (side, list) => {
    const sorted = list.map(pad).filter(i => anchors[i]).sort((p, q) => anchors[p][1] - anchors[q][1]);
    const rowH = (H - 16) / Math.max(sorted.length, 1);
    const boxW = 236;
    return sorted.map((input, i) => {
      const used = byInput[input] || [];
      const y = 8 + i * rowH;
      const x = side === 'left' ? 4 : W - 4 - boxW;
      const [ax, ay] = anchors[input];
      const lineX = side === 'left' ? x + boxW : x;
      const elbow = side === 'left' ? BOX.x - 10 : BOX.x + BOX.w + 10;
      const mid = y + (rowH - 4) / 2;
      return (
        <g key={input} className={`pd-callout ${used.length ? 'used' : ''} ${selected === input ? 'selected' : ''} ${hover === input ? 'hl' : ''}`} {...events(input)}>
          <polyline points={`${lineX},${mid} ${elbow},${mid} ${ax},${ay}`} className="pd-line" />
          <circle cx={ax} cy={ay} r={2.5} className="pd-dot" />
          <foreignObject x={x} y={y} width={boxW} height={rowH - 4}>
            <div className={`pd-label ${side}`}>
              <strong>{labelFor(input)}</strong>
              <span>{used.length ? `${used[0].name}${used.length > 1 ? ` +${used.length - 1}` : ''}` : 'frei'}</span>
            </div>
          </foreignObject>
        </g>
      );
    });
  };

  return (
    <svg ref={outerRef} className="pd pds" viewBox={`0 0 ${W} ${H}`} role="group" aria-label="Controller">
      {extras.filter(e => e.label).map(e => (
        <g key={e.input} {...events(e.input)}>
          <rect x={e.rect.x} y={e.rect.y} width={e.rect.w} height={e.rect.h} rx={e.round} className={cls(e.input)}>{tip(e.input)}</rect>
          <text x={e.rect.x + e.rect.w / 2} y={e.rect.y + e.rect.h / 2} className="pds-label">{e.label}</text>
        </g>
      ))}
      <svg ref={artRef} x={art.x} y={art.y} width={art.w} height={art.h} viewBox={viewBox} className="pds-art" onClick={onArtClick} onMouseOver={onArtOver} onMouseLeave={() => setHover(null)} dangerouslySetInnerHTML={{ __html: inner }} />
      {extras.filter(e => !e.label).map(e => (e.circle
        ? <circle key={e.input} cx={e.circle.cx} cy={e.circle.cy} r={e.circle.r} className={cls(e.input)} {...events(e.input)}>{tip(e.input)}</circle>
        : e.d
        ? <path key={e.input} d={e.d} className={cls(e.input)} {...events(e.input)}>{tip(e.input)}</path>
        : <rect key={e.input} x={e.rect.x} y={e.rect.y} width={e.rect.w} height={e.rect.h} rx={4} className={`${cls(e.input)} pds-overlay`} {...events(e.input)}>{tip(e.input)}</rect>))}
      {callouts('left', LEFT_SIDE)}
      {callouts('right', RIGHT_SIDE)}
    </svg>
  );
}
