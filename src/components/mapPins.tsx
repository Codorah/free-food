import L from 'leaflet';
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MapPin, Utensils } from 'lucide-react';
import { categoryOf } from '../lib/events';

export const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
export const TILE_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

const svg = (node: ReactElement) => renderToStaticMarkup(node);
const toSvgDataUrl = (markup: string) => `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(markup)}`;

/* ---------- Leaflet icons (fallback) ---------- */

/** Pill marker: category icon + number of people going (Map screen). */
export function eventPin(type: string | null, going: number, selected: boolean) {
  const cat = categoryOf(type);
  const style = selected
    ? 'background:#a73300;color:#ffefeb;border:2px solid #fff;transform:scale(1.08);'
    : cat.id === 'mariage'
      ? 'background:#ffc885;color:#663f00;border:2px solid #fff;'
      : 'background:#fff;color:#312e2a;border:1px solid #b2aca6;';
  const iconColor = selected || cat.id === 'mariage' ? 'currentColor' : '#a73300';
  return L.divIcon({
    className: 'mivadounuu-pin',
    html: `<div style="${style}display:inline-flex;align-items:center;gap:4px;padding:4px 10px;border-radius:9999px;box-shadow:0 6px 16px rgba(49,46,42,.18);font:600 12px/16px 'Instrument Sans',sans-serif;white-space:nowrap;transition:transform .12s ease-out">${svg(
      <cat.icon size={15} color={iconColor} strokeWidth={2.2} />,
    )}<span>${going}</span></div>`,
    iconSize: [56, 28],
    iconAnchor: [28, 14],
  });
}

/** Round orange pin (event detail mini-map, create form picker). */
export const foodPin = L.divIcon({
  className: 'mivadounuu-pin',
  html: `<div style="width:40px;height:40px;border-radius:9999px;background:#a73300;color:#ffefeb;display:flex;align-items:center;justify-content:center;border:2px solid #fff;box-shadow:0 6px 16px rgba(49,46,42,.25)">${svg(
    <Utensils size={19} strokeWidth={2.2} />,
  )}</div>`,
  iconSize: [40, 40],
  iconAnchor: [20, 20],
});

export const pickPin = L.divIcon({
  className: 'mivadounuu-pin',
  html: `<div style="width:40px;height:40px;border-radius:9999px;background:#a73300;color:#ffefeb;display:flex;align-items:center;justify-content:center;border:2px solid #fff;box-shadow:0 6px 16px rgba(49,46,42,.25)">${svg(
    <MapPin size={20} strokeWidth={2.2} />,
  )}</div>`,
  iconSize: [40, 40],
  iconAnchor: [20, 38],
});

/** "You are here" dot. */
export const mePin = L.divIcon({
  className: 'mivadounuu-pin',
  html: `<div style="position:relative;width:32px;height:32px;display:flex;align-items:center;justify-content:center"><span style="position:absolute;inset:0;border-radius:9999px;background:#ff794a;opacity:.35"></span><span style="position:relative;width:16px;height:16px;border-radius:9999px;background:#a73300;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.2)"></span></div>`,
  iconSize: [32, 32],
  iconAnchor: [16, 16],
});

/* ---------- Google Maps SVG icons ---------- */

export interface GoogleSvgIconSpec {
  url: string;
  width: number;
  height: number;
  anchorX: number;
  anchorY: number;
}

/** Pill marker icon for Google Maps Marker (no Map ID required). */
export function eventGooglePin(type: string | null, going: number, selected: boolean): GoogleSvgIconSpec {
  const cat = categoryOf(type);
  const bg = selected ? '#a73300' : cat.id === 'mariage' ? '#ffc885' : '#ffffff';
  const fg = selected ? '#ffefeb' : cat.id === 'mariage' ? '#663f00' : '#312e2a';
  const iconColor = selected || cat.id === 'mariage' ? fg : '#a73300';
  const border = selected || cat.id === 'mariage' ? '#ffffff' : '#b2aca6';
  const label = String(going);
  const width = Math.max(58, 36 + label.length * 8);
  const height = 30;
  const iconMarkup = svg(<cat.icon size={15} color={iconColor} strokeWidth={2.2} />)
    .replace('<svg ', '<svg x="10" y="7.5" ');

  const markup = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <rect x="1.5" y="1.5" width="${width - 3}" height="${height - 3}" rx="13.5" fill="${bg}" stroke="${border}" stroke-width="2"/>
    ${iconMarkup}
    <text x="${width - 11}" y="19.5" text-anchor="end" fill="${fg}" font-family="Instrument Sans, system-ui, sans-serif" font-size="12" font-weight="700">${label}</text>
  </svg>`;

  return {
    url: toSvgDataUrl(markup),
    width,
    height,
    anchorX: width / 2,
    anchorY: height / 2,
  };
}

function circleGooglePin(icon: ReactElement, anchorY: number): GoogleSvgIconSpec {
  const iconMarkup = svg(icon).replace('<svg ', '<svg x="11" y="11" ');
  const markup = `<svg xmlns="http://www.w3.org/2000/svg" width="42" height="42" viewBox="0 0 42 42">
    <circle cx="21" cy="21" r="19" fill="#a73300" stroke="#ffffff" stroke-width="2.5"/>
    ${iconMarkup}
  </svg>`;
  return { url: toSvgDataUrl(markup), width: 42, height: 42, anchorX: 21, anchorY };
}

export const foodGooglePin = circleGooglePin(<Utensils size={20} color="#ffefeb" strokeWidth={2.2} />, 21);
export const pickGooglePin = circleGooglePin(<MapPin size={20} color="#ffefeb" strokeWidth={2.2} />, 38);

export const meGooglePin: GoogleSvgIconSpec = {
  url: toSvgDataUrl(
    `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
      <circle cx="16" cy="16" r="15" fill="#ff794a" fill-opacity="0.35"/>
      <circle cx="16" cy="16" r="7.5" fill="#a73300" stroke="#ffffff" stroke-width="2.5"/>
    </svg>`,
  ),
  width: 32,
  height: 32,
  anchorX: 16,
  anchorY: 16,
};
