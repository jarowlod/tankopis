/** Makes with a logo in public/brands/<slug>.png (see public/brands/NOTICE.txt). */
const SLUGS = new Set([
  'alfa-romeo', 'audi', 'bmw', 'byd', 'chevrolet', 'citroen', 'cupra', 'dacia', 'fiat', 'ford', 'honda', 'hyundai', 'jaguar',
  'jeep', 'kia', 'lancia', 'land-rover', 'lexus', 'mazda', 'mercedes-benz', 'mg', 'mini', 'mitsubishi', 'nissan', 'opel',
  'peugeot', 'porsche', 'renault', 'saab', 'seat', 'skoda', 'smart', 'subaru', 'suzuki', 'tesla', 'toyota', 'volkswagen', 'volvo',
]);

const ALIASES: Record<string, string> = {
  vw: 'volkswagen', mercedes: 'mercedes-benz', merc: 'mercedes-benz', mb: 'mercedes-benz', alfa: 'alfa-romeo',
  landrover: 'land-rover', 'range-rover': 'land-rover', citroën: 'citroen', škoda: 'skoda',
};

/** Logo URL for a free-text make ("VW", "Škoda", "mercedes benz"), or null when we have none. */
export function brandLogo(make: string | null | undefined): string | null {
  if (!make) return null;
  const raw = make.trim().toLowerCase().replace(/\s+/g, '-');
  const slug = ALIASES[raw] ?? raw.normalize('NFD').replace(/[̀-ͯ]/g, '');
  const hit = SLUGS.has(slug) ? slug : ALIASES[slug] ?? [...SLUGS].find(s => slug.startsWith(s + '-'));
  return hit && SLUGS.has(hit) ? `brands/${hit}.png` : null;
}

export function initials(name: string): string {
  return name.trim().split(/\s+/).slice(0, 2).map(w => w[0]?.toUpperCase() ?? '').join('') || '?';
}
