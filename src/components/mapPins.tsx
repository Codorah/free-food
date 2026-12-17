import L from 'leaflet';
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MapPin, Utensils } from 'lucide-react';
import { categoryOf } from '../lib/events';

export const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
export const TILE_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

const svg = (node: ReactElement) => renderToStaticMarkup(node);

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
    className: 'midounu-pin',
    html: `<div style="${style}display:inline-flex;align-items:center;gap:4px;padding:4px 10px;border-radius:9999px;box-shadow:0 6px 16px rgba(49,46,42,.18);font:600 12px/16px 'Instrument Sans',sans-serif;white-space:nowrap;transition:transform .12s ease-out">${svg(
      <cat.icon size={15} color={iconColor} strokeWidth={2.2} />,
    )}<span>${going}</span></div>`,
    iconSize: [56, 28],
    iconAnchor: [28, 14],
  });
}

/** Round orange pin (event detail mini-map, create form picker). */
export const foodPin = L.divIcon({
  className: 'midounu-pin',
  html: `<div style="width:40px;height:40px;border-radius:9999px;background:#a73300;color:#ffefeb;display:flex;align-items:center;justify-content:center;border:2px solid #fff;box-shadow:0 6px 16px rgba(49,46,42,.25)">${svg(
    <Utensils size={19} strokeWidth={2.2} />,
  )}</div>`,
  iconSize: [40, 40],
  iconAnchor: [20, 20],
});

export const pickPin = L.divIcon({
  className: 'midounu-pin',
  html: `<div style="width:40px;height:40px;border-radius:9999px;background:#a73300;color:#ffefeb;display:flex;align-items:center;justify-content:center;border:2px solid #fff;box-shadow:0 6px 16px rgba(49,46,42,.25)">${svg(
    <MapPin size={20} strokeWidth={2.2} />,
  )}</div>`,
  iconSize: [40, 40],
  iconAnchor: [20, 38],
});

/** "You are here" dot. */
export const mePin = L.divIcon({
  className: 'midounu-pin',
  html: `<div style="position:relative;width:32px;height:32px;display:flex;align-items:center;justify-content:center"><span style="position:absolute;inset:0;border-radius:9999px;background:#ff794a;opacity:.35"></span><span style="position:relative;width:16px;height:16px;border-radius:9999px;background:#a73300;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.2)"></span></div>`,
  iconSize: [32, 32],
  iconAnchor: [16, 16],
});
