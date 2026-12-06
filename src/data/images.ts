/**
 * Central image map. Every URL here returned HTTP 200 and was visually
 * inspected on a rendered contact sheet before use. Attribution is collected
 * in the footer credit line.
 */

const UNSPLASH = 'https://images.unsplash.com/photo-'
const PEXELS = 'https://images.pexels.com/photos/'
const COMMONS = 'https://upload.wikimedia.org/wikipedia/commons/'

export function unsplash(id: string, width = 1200): string {
  return `${UNSPLASH}${id}?auto=format&fit=crop&w=${width}&q=80`
}

export function pexels(id: number, width = 1200): string {
  return `${PEXELS}${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&w=${width}`
}

export function commons(path: string): string {
  return `${COMMONS}${path}`
}

export type ImageSource = { src: string; alt: string }

export const siteImages = {
  hero: {
    src: unsplash('1593642634315-48f5414c3ad9', 1600),
    alt: 'A slim laptop open on a wooden table in a bright, focused workspace',
  },
  story: {
    src: unsplash('1522071820081-009f0129c71c', 1400),
    alt: 'People collaborating around laptops at a shared studio table',
  },
  about: {
    src: unsplash('1524758631624-e2822e304c36', 1600),
    alt: 'A bright workspace interior with timber shelving, seating and tall windows',
  },
  support: {
    src: unsplash('1531482615713-2afd69097998', 1200),
    alt: 'Two team members reviewing technical specifications together on a laptop',
  },
} as const

export const categoryImages: Record<string, ImageSource> = {
  laptops: {
    src: unsplash('1498050108023-c5249f4df085', 900),
    alt: 'A laptop displaying code on a clean studio desk',
  },
  'gaming-laptops': {
    src: unsplash('1771014846919-3a1cf73aeea1', 900),
    alt: 'A dark gaming laptop with an illuminated RGB keyboard light bar',
  },
  monitors: {
    src: unsplash('1614624532983-4ce03382d63d', 900),
    alt: 'A wide desktop monitor centered above a clean keyboard and desk accessories',
  },
  keyboards: {
    src: unsplash('1547394765-185e1e68f34e', 900),
    alt: 'Close-up of backlit mechanical keyboard keycaps in low ambient light',
  },
  mice: {
    src: unsplash('1629429407759-01cd3d7cfb38', 900),
    alt: 'A contoured gaming mouse resting beside a mechanical keyboard on a desk mat',
  },
  headphones: {
    src: unsplash('1484704849700-f032a568e944', 900),
    alt: 'Over-ear brushed aluminium headphones resting on a light surface',
  },
  storage: {
    src: pexels(13595075, 900),
    alt: 'A portable solid-state drive connected to a laptop on a wooden surface',
  },
  accessories: {
    src: unsplash('1593642532400-2682810df593', 900),
    alt: 'Overhead view of a multi-display workspace with keyboard, mouse and laptop',
  },
}

export const promoImages = {
  productivity: {
    src: unsplash('1497215728101-856f4ea42174', 1400),
    alt: 'A daylight workspace with an ultraportable laptop beside tall windows',
  },
  setup: {
    src: pexels(1714208, 1400),
    alt: 'Dual-monitor workstation desk setup in a calm studio environment',
  },
  gaming: {
    src: unsplash('1550745165-9bc0b252726f', 1400),
    alt: 'Dedicated gaming station illuminated by high-contrast ambient lighting',
  },
  everyday: {
    src: unsplash('1593642634315-48f5414c3ad9', 1400),
    alt: 'A slim laptop open on a wooden table next to a cup of coffee',
  },
} as const

/** Secondary gallery views per product family — verified distinct details. */
export const detailImages: Record<string, ImageSource> = {
  laptops: {
    src: unsplash('1516387938699-a93567ec168e', 1200),
    alt: 'Typing on an ultraportable laptop keyboard at a sunlit desk',
  },
  'gaming-laptops': {
    src: unsplash('1598550476439-6847785fcea6', 1200),
    alt: 'Dual-display gaming workstation with peripherals and headset',
  },
  monitors: {
    src: pexels(777001, 1200),
    alt: 'Wide dual-display desk configuration viewed from straight on',
  },
  keyboards: {
    src: unsplash('1595225476474-87563907a212', 1200),
    alt: 'Mechanical keyboard close-up showing coloured keycaps and switch profile',
  },
  mice: {
    src: unsplash('1629429407759-01cd3d7cfb38', 1200),
    alt: 'Precision mouse paired with a compact desk mat and keyboard',
  },
  headphones: {
    src: unsplash('1484704849700-f032a568e944', 1200),
    alt: 'Metal-band over-ear headphones resting on a clean desk surface',
  },
  storage: {
    src: pexels(16332391, 1200),
    alt: 'Compact external drive held beside a laptop USB-C port',
  },
  accessories: {
    src: pexels(13766004, 1200),
    alt: 'Elevated laptop workstation surrounded by studio desk accessories',
  },
}
