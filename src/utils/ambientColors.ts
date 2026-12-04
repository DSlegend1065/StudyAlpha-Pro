export interface AmbientPalette {
  id: string;
  name: string;
  primary: string;    // e.g. 'rgba(6, 182, 212, 0.35)' (cyan)
  secondary: string;  // e.g. 'rgba(59, 130, 246, 0.30)' (blue)
  accent: string;     // e.g. 'rgba(147, 51, 234, 0.25)' (purple)
  hex: string;
}

export const AMBIENT_PALETTES: Record<string, AmbientPalette> = {
  default: {
    id: 'default',
    name: 'Deep Blue Nebula',
    primary: 'rgba(14, 165, 233, 0.35)',   // Sky Blue
    secondary: 'rgba(99, 102, 241, 0.30)',  // Indigo
    accent: 'rgba(236, 72, 153, 0.20)',    // Subtle Pink
    hex: '#0ea5e9'
  },
  physics: {
    id: 'physics',
    name: 'Quantum Cyan',
    primary: 'rgba(6, 182, 212, 0.40)',    // Vibrant Cyan
    secondary: 'rgba(59, 130, 246, 0.35)', // Electric Blue
    accent: 'rgba(16, 185, 129, 0.25)',    // Emerald
    hex: '#06b6d4'
  },
  chemistry: {
    id: 'chemistry',
    name: 'Cosmic Violet',
    primary: 'rgba(168, 85, 247, 0.40)',   // Purple
    secondary: 'rgba(236, 72, 153, 0.35)',  // Pink Fuchsia
    accent: 'rgba(99, 102, 241, 0.25)',    // Indigo
    hex: '#a855f7'
  },
  biology: {
    id: 'biology',
    name: 'Bio Emerald',
    primary: 'rgba(16, 185, 129, 0.40)',   // Emerald Green
    secondary: 'rgba(20, 184, 166, 0.35)',  // Teal
    accent: 'rgba(132, 204, 22, 0.25)',    // Lime Aura
    hex: '#10b981'
  },
  math: {
    id: 'math',
    name: 'Hyper Blue',
    primary: 'rgba(59, 130, 246, 0.40)',   // Royal Blue
    secondary: 'rgba(99, 102, 241, 0.35)',  // Indigo
    accent: 'rgba(6, 182, 212, 0.25)',     // Cyan
    hex: '#3b82f6'
  },
  it: {
    id: 'it',
    name: 'Cyber Neon Indigo',
    primary: 'rgba(99, 102, 241, 0.40)',   // Indigo
    secondary: 'rgba(168, 85, 247, 0.35)',  // Purple
    accent: 'rgba(6, 182, 212, 0.25)',     // Cyan
    hex: '#6366f1'
  },
  hindi: {
    id: 'hindi',
    name: 'Warm Amber Flame',
    primary: 'rgba(245, 158, 11, 0.40)',   // Amber
    secondary: 'rgba(239, 68, 68, 0.30)',   // Crimson Red
    accent: 'rgba(251, 191, 36, 0.25)',    // Yellow Gold
    hex: '#f59e0b'
  },
  hindi_b: {
    id: 'hindi_b',
    name: 'Emerald Chalkboard',
    primary: 'rgba(20, 184, 166, 0.40)',   // Teal
    secondary: 'rgba(245, 158, 11, 0.30)',  // Amber Gold
    accent: 'rgba(16, 185, 129, 0.25)',    // Emerald
    hex: '#14b8a6'
  },
  sanskrit: {
    id: 'sanskrit',
    name: 'Saffron Heritage',
    primary: 'rgba(249, 115, 22, 0.40)',   // Saffron Orange
    secondary: 'rgba(245, 158, 11, 0.35)',  // Warm Amber
    accent: 'rgba(239, 68, 68, 0.25)',     // Crimson
    hex: '#f97316'
  },
  english: {
    id: 'english',
    name: 'Rose Quartz',
    primary: 'rgba(244, 63, 94, 0.40)',    // Rose Pink
    secondary: 'rgba(236, 72, 153, 0.35)',  // Fuchsia
    accent: 'rgba(168, 85, 247, 0.25)',    // Purple
    hex: '#f43f5e'
  },
  sst: {
    id: 'sst',
    name: 'Bronze Horizon',
    primary: 'rgba(217, 119, 6, 0.40)',    // Bronze Amber
    secondary: 'rgba(234, 88, 12, 0.35)',  // Burnt Orange
    accent: 'rgba(180, 83, 9, 0.25)',      // Deep Earth
    hex: '#d97706'
  },
  marathon: {
    id: 'marathon',
    name: 'Marathon Gold',
    primary: 'rgba(234, 179, 8, 0.45)',    // Gold
    secondary: 'rgba(249, 115, 22, 0.35)',  // Vibrant Orange
    accent: 'rgba(239, 68, 68, 0.25)',     // Red Flare
    hex: '#eab308'
  },
  mps: {
    id: 'mps',
    name: 'Ruby Radiance',
    primary: 'rgba(244, 63, 94, 0.40)',    // Rose Red
    secondary: 'rgba(217, 70, 239, 0.35)',  // Magenta
    accent: 'rgba(99, 102, 241, 0.25)',    // Indigo
    hex: '#f43f5e'
  },
  next_toppers: {
    id: 'next_toppers',
    name: 'Emerald Mint',
    primary: 'rgba(16, 185, 129, 0.38)',
    secondary: 'rgba(20, 184, 166, 0.32)',
    accent: 'rgba(6, 182, 212, 0.24)',
    hex: '#10b981'
  },
  pw: {
    id: 'pw',
    name: 'Obsidian Silver',
    primary: 'rgba(100, 116, 139, 0.34)',
    secondary: 'rgba(56, 189, 248, 0.26)',
    accent: 'rgba(148, 163, 184, 0.22)',
    hex: '#64748b'
  },
  science_and_fun: {
    id: 'science_and_fun',
    name: 'Electric Canary',
    primary: 'rgba(234, 179, 8, 0.40)',
    secondary: 'rgba(56, 189, 248, 0.30)',
    accent: 'rgba(245, 158, 11, 0.24)',
    hex: '#eab308'
  }
};

export function getAmbientPalette(subjectId?: string | null): AmbientPalette {
  if (!subjectId) return AMBIENT_PALETTES.default;
  const normalized = subjectId
    .toLowerCase()
    .trim()
    .replace(/^(udaan|p45|abhay)_/, '');
  return AMBIENT_PALETTES[normalized] || AMBIENT_PALETTES.default;
}
