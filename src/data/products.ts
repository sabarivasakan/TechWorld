import type { Category, CategoryId, Product } from '../types'
import catalogJson from './indiaCatalog.json'

export const products: Product[] = catalogJson as Product[]

export const categories: Category[] = [
  {
    id: 'laptops',
    name: 'Laptops',
    shortName: 'Laptops',
    mood: 'tall',
    description: 'Ultraportables, student workhorses, and business notebooks verified for India.',
    image: {
      src: '/products/apple-macbook-air-13-m5.jpg',
      alt: 'Apple MacBook Air 13 M5 open studio view',
    },
  },
  {
    id: 'gaming-laptops',
    name: 'Gaming Laptops',
    shortName: 'Gaming',
    mood: 'wide',
    description: 'High-refresh GeForce RTX laptops for 3D design, ML, and frame rates.',
    image: {
      src: '/products/asus-rog-zephyrus-g14.jpg',
      alt: 'ASUS ROG Zephyrus G14 Eclipse Gray gaming laptop',
    },
  },
  {
    id: 'desktops',
    name: 'Desktops & AIOs',
    shortName: 'Desktops',
    mood: 'regular',
    description: 'Compact Mac mini, 4.5K iMac, expandable towers, and Windows All-in-Ones.',
    image: {
      src: '/products/apple-mac-mini-m4.jpg',
      alt: 'Apple Mac mini M4 desktop chassis',
    },
  },
  {
    id: 'monitors',
    name: 'Monitors',
    shortName: 'Monitors',
    mood: 'regular',
    description: '4K USB-C hub and curved WQHD displays for clean single-cable desks.',
    image: {
      src: '/products/dell-ultrasharp-27-4k.jpg',
      alt: 'Dell UltraSharp 27 4K USB-C Hub Monitor',
    },
  },
  {
    id: 'keyboards',
    name: 'Keyboards',
    shortName: 'Keyboards',
    mood: 'regular',
    description: 'Wireless mechanical and quiet scissor keyboards for multi-device setups.',
    image: {
      src: '/products/keychron-k2-pro.jpg',
      alt: 'Keychron K2 Pro QMK/VIA wireless mechanical keyboard',
    },
  },
  {
    id: 'mice',
    name: 'Mice',
    shortName: 'Mice',
    mood: 'regular',
    description: 'Ergonomic glass-tracking mice, esports sensors, and silent travel models.',
    image: {
      src: '/products/logitech-mx-master-3s.jpg',
      alt: 'Logitech MX Master 3S wireless mouse',
    },
  },
  {
    id: 'headphones',
    name: 'Headphones',
    shortName: 'Audio',
    mood: 'regular',
    description: 'Adaptive noise cancelling headphones and wired voice-clarity headsets.',
    image: {
      src: '/products/sony-wh-1000xm5.jpg',
      alt: 'Sony WH-1000XM5 wireless headphones',
    },
  },
  {
    id: 'storage',
    name: 'Storage',
    shortName: 'Storage',
    mood: 'regular',
    description: 'Pocket USB-C solid-state drives for fast media transfers and backups.',
    image: {
      src: '/products/wd-my-passport-ssd-2tb.jpg',
      alt: 'WD My Passport SSD 2TB portable storage',
    },
  },
  {
    id: 'accessories',
    name: 'Laptop Accessories',
    shortName: 'Accessories',
    mood: 'wide',
    description: 'Commercial USB-C docks, GaN wall chargers, backpacks, webcams, and cooling pads.',
    image: {
      src: '/products/dell-wd19s-docking-station.jpg',
      alt: 'Dell WD19S 130W USB-C Docking Station',
    },
  },
  {
    id: 'gadgets',
    name: 'Technical Gadgets',
    shortName: 'Gadgets',
    mood: 'regular',
    description: 'Pen tablets, macro consoles, USB microphones, Wi-Fi 6 routers, light bars, and hardware passkeys.',
    image: {
      src: '/products/elgato-stream-deck-mk2.jpg',
      alt: 'Elgato Stream Deck MK.2 LCD macro controller',
    },
  },
]

const categoryByIdMap = new Map(categories.map((category) => [category.id, category]))
const productByIdMap = new Map(products.map((product) => [product.id, product]))
const productBySlugMap = new Map(products.map((product) => [product.slug, product]))

export const brands = Array.from(new Set(products.map((product) => product.brand))).sort()

export function getProduct(slug: string): Product | undefined {
  return productBySlugMap.get(slug)
}

export function getProductById(id: string): Product | undefined {
  return productByIdMap.get(id)
}

export function getCategory(id: CategoryId | string): Category | undefined {
  return categoryByIdMap.get(id as CategoryId)
}

export function categoryCount(id: CategoryId | string): number {
  return products.filter((product) => product.category === id).length
}

export function relatedProducts(product: Product, limit = 4): Product[] {
  const sameCategory = products.filter(
    (candidate) => candidate.id !== product.id && candidate.category === product.category,
  )
  const others = products.filter(
    (candidate) => candidate.id !== product.id && candidate.category !== product.category,
  )
  return [...sameCategory, ...others].slice(0, limit)
}
