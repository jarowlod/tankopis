export const EVENT_TYPES = ['FUEL', 'OIL_CHANGE', 'SERVICE', 'REPAIR', 'INSPECTION', 'INSURANCE', 'TIRES', 'OTHER'] as const;
export type EventType = (typeof EVENT_TYPES)[number];

export const EVENT_LABELS: Record<EventType, string> = {
  FUEL: 'Tankowanie',
  OIL_CHANGE: 'Wymiana oleju',
  SERVICE: 'Serwis',
  REPAIR: 'Naprawa',
  INSPECTION: 'Przegląd',
  INSURANCE: 'Ubezpieczenie',
  TIRES: 'Opony',
  OTHER: 'Inne',
};

export const EVENT_ICONS: Record<EventType, string> = {
  FUEL: 'water-outline',
  OIL_CHANGE: 'flask-outline',
  SERVICE: 'construct-outline',
  REPAIR: 'hammer-outline',
  INSPECTION: 'clipboard-outline',
  INSURANCE: 'shield-checkmark-outline',
  TIRES: 'ellipse-outline',
  OTHER: 'ellipsis-horizontal-outline',
};

export const EVENT_COLORS: Record<EventType, string> = {
  FUEL: '#0ea5e9',
  OIL_CHANGE: '#a16207',
  SERVICE: '#f59e0b',
  REPAIR: '#ef4444',
  INSPECTION: '#8b5cf6',
  INSURANCE: '#10b981',
  TIRES: '#475569',
  OTHER: '#a1a1aa',
};

export interface Vehicle {
  id: string;
  name: string;
  make: string | null;
  model: string | null;
  plate: string | null;
  fuelType: string | null;
  createdAt: string;
}

export interface VehicleEvent {
  id: string;
  vehicleId: string;
  type: EventType;
  date: string; // YYYY-MM-DD
  odometer: number | null;
  cost: number | null;
  note: string | null;
}

export interface FuelEntry {
  eventId: string;
  liters: number;
  pricePerLiter: number | null;
  fullTank: number; // SQLite boolean 0/1
}

export interface Reminder {
  id: string;
  vehicleId: string;
  title: string;
  dueDate: string | null;
  dueOdometer: number | null;
  done: number;
}

/** Event joined with its optional fuel entry, as shown on the timeline. */
export type TimelineItem = VehicleEvent & Partial<Omit<FuelEntry, 'eventId'>> & { photos?: number };

export type AttachmentKind = 'RECEIPT' | 'ODOMETER' | 'OTHER';
/** Photo kept with an event: a receipt/invoice or the odometer. data is a JPEG data: URL. */
export interface Attachment {
  id: string;
  eventId: string;
  kind: AttachmentKind;
  mime: string;
  data: string;
  createdAt: string;
}

export interface Backup {
  app: 'tankopis';
  version: 1;
  exportedAt: string;
  vehicles: Vehicle[];
  events: VehicleEvent[];
  fuelEntries: FuelEntry[];
  reminders: Reminder[];
  /** Optional: backups made before photos existed have none. */
  attachments?: Attachment[];
}
