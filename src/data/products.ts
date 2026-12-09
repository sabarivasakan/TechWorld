import type { Category, Product } from '../types'
import extraProducts from './extraProducts.json'
import { categoryImages, commons, detailImages, pexels, unsplash } from './images'

const primary = (src: string, alt: string) => ({ src, alt })

const products: Product[] = [
  {
    id: 'p01',
    slug: 'asus-zenbook-14-oled',
    name: 'ASUS Zenbook 14 OLED',
    brand: 'ASUS',
    category: 'laptops',
    price: 124990,
    stock: 'in-stock',
    summary: 'A 14-inch OLED ultraportable built for focused work through a full day.',
    description:
      'The Zenbook 14 puts a crisp 3K 120Hz OLED display inside a light aluminium chassis. Designed for mobile productivity, it stays silent during writing, spreadsheets and video calls while offering long battery endurance.',
    specs: [
      { label: 'Processor', value: 'Intel Core Ultra 7 155H' },
      { label: 'Memory', value: '16GB LPDDR5x' },
      { label: 'Storage', value: '1TB NVMe SSD' },
      { label: 'Display', value: '14in 3K OLED, 120Hz' },
      { label: 'Weight', value: '1.2kg' },
      { label: 'Operating system', value: 'Windows 11 Home' },
    ],
    images: [
      primary(unsplash('1496181133206-80ce9b88a853', 1200), 'Slim silver ultraportable laptop open on a bright minimal desk'),
      detailImages.laptops,
    ],
    featured: true,
    releasedAt: '2026-02-11',
  },
  {
    id: 'p02',
    slug: 'lenovo-ideapad-slim-5',
    name: 'Lenovo IdeaPad Slim 5',
    brand: 'Lenovo',
    category: 'laptops',
    price: 69990,
    stock: 'in-stock',
    summary: 'A balanced 15-inch laptop for study, documents and everyday multitasking.',
    description:
      'The IdeaPad Slim 5 keeps the essentials crisp: a responsive keyboard, a bright 16:10 matte display and reliable all-day endurance for office suites, browsers and remote meetings.',
    specs: [
      { label: 'Processor', value: 'AMD Ryzen 5 8645HS' },
      { label: 'Memory', value: '16GB DDR5' },
      { label: 'Storage', value: '512GB NVMe SSD' },
      { label: 'Display', value: '15.6in IPS, 1920 x 1200' },
      { label: 'Weight', value: '1.6kg' },
      { label: 'Operating system', value: 'Windows 11 Home' },
    ],
    images: [
      primary(unsplash('1445620466293-d6316372ab59', 1200), 'Close-up side profile of a sleek silver laptop on a grey desk'),
      detailImages.laptops,
    ],
    releasedAt: '2025-09-03',
  },
  {
    id: 'p03',
    slug: 'hp-pavilion-15',
    name: 'HP Pavilion 15',
    brand: 'HP',
    category: 'laptops',
    price: 64990,
    stock: 'in-stock',
    summary: 'An everyday 15.6-inch laptop with a full-size keyboard and anti-glare panel.',
    description:
      'The Pavilion 15 handles study sessions, video calls and browser-heavy workflows smoothly. Its matte Full HD display cuts reflections in bright rooms, and the keyboard includes a dedicated numeric keypad.',
    specs: [
      { label: 'Processor', value: 'Intel Core i5-1335U' },
      { label: 'Memory', value: '8GB DDR4' },
      { label: 'Storage', value: '512GB NVMe SSD' },
      { label: 'Display', value: '15.6in IPS, 1920 x 1080' },
      { label: 'Weight', value: '1.75kg' },
      { label: 'Operating system', value: 'Windows 11 Home' },
    ],
    images: [
      primary(unsplash('1593642632823-8f785ba67e45', 1200), 'Thin-bezel laptop open on a clean wooden worktable'),
      detailImages.laptops,
    ],
    releasedAt: '2025-06-18',
  },
  {
    id: 'p04',
    slug: 'dell-inspiron-15',
    name: 'Dell Inspiron 15',
    brand: 'Dell',
    category: 'laptops',
    price: 54990,
    stock: 'low-stock',
    summary: 'A practical 15-inch workstation with accessible memory and storage slots.',
    description:
      'The Inspiron 15 covers core computing tasks cleanly while keeping internal memory and NVMe slots accessible for future upgrades, alongside standard USB-A, USB-C and HDMI ports.',
    specs: [
      { label: 'Processor', value: 'Intel Core i5-1235U' },
      { label: 'Memory', value: '8GB DDR4, one slot free' },
      { label: 'Storage', value: '256GB NVMe SSD' },
      { label: 'Display', value: '15.6in IPS, 1920 x 1080' },
      { label: 'Weight', value: '1.65kg' },
      { label: 'Operating system', value: 'Windows 11 Home' },
    ],
    images: [
      primary(unsplash('1588872657578-7efd1f1555ed', 1200), 'Dark grey Dell laptop open on a pale studio desk'),
      detailImages.laptops,
    ],
    releasedAt: '2025-04-22',
  },
  {
    id: 'p05',
    slug: 'dell-xps-13',
    name: 'Dell XPS 13',
    brand: 'Dell',
    category: 'laptops',
    price: 129990,
    stock: 'in-stock',
    badge: 'Featured',
    summary: 'A compact 13.4-inch aluminium ultrabook built for travel and long writing sessions.',
    description:
      'Machined from solid aluminium, the XPS 13 pairs an ultra-thin footprint with a high-contrast 16:10 display and Intel Core Ultra processing for fast mobile productivity.',
    specs: [
      { label: 'Processor', value: 'Intel Core Ultra 7 155H' },
      { label: 'Memory', value: '16GB LPDDR5x' },
      { label: 'Storage', value: '512GB NVMe SSD' },
      { label: 'Display', value: '13.4in IPS, 1920 x 1200' },
      { label: 'Weight', value: '1.19kg' },
      { label: 'Operating system', value: 'Windows 11 Home' },
    ],
    images: [
      primary(unsplash('1587614382346-4ec70e388b28', 1200), 'Compact silver laptop on a pale stone desk beside eyewear'),
      detailImages.laptops,
    ],
    featured: true,
    releasedAt: '2026-01-09',
  },
  {
    id: 'p06',
    slug: 'acer-aspire-5',
    name: 'Acer Aspire 5',
    brand: 'Acer',
    category: 'laptops',
    price: 44990,
    stock: 'in-stock',
    summary: 'A straightforward 15.6-inch laptop for web workflows, study and daily tasks.',
    description:
      'The Aspire 5 delivers responsive SSD performance, a crisp Full HD IPS display and full connectivity at an accessible price point for students and home offices.',
    specs: [
      { label: 'Processor', value: 'AMD Ryzen 5 7520U' },
      { label: 'Memory', value: '8GB LPDDR5' },
      { label: 'Storage', value: '256GB NVMe SSD' },
      { label: 'Display', value: '15.6in IPS, 1920 x 1080' },
      { label: 'Weight', value: '1.78kg' },
      { label: 'Operating system', value: 'Windows 11 Home' },
    ],
    images: [
      primary(unsplash('1531297484001-80022131f5a1', 1200), 'Sleek laptop angled open in moody studio lighting'),
      detailImages.laptops,
    ],
    releasedAt: '2025-03-14',
  },
  {
    id: 'p07',
    slug: 'apple-macbook-air-13',
    name: 'Apple MacBook Air 13 (M3)',
    brand: 'Apple',
    category: 'laptops',
    price: 114900,
    stock: 'in-stock',
    summary: 'Fanless M3 performance with a Liquid Retina display in a slim 1.24kg frame.',
    description:
      'With a completely silent fanless thermal design and Apple M3 silicon, the MacBook Air 13 powers smoothly through code, photo work and multi-tab research with all-day battery stamina.',
    specs: [
      { label: 'Processor', value: 'Apple M3, 8-core CPU' },
      { label: 'Memory', value: '8GB unified memory' },
      { label: 'Storage', value: '256GB SSD' },
      { label: 'Display', value: '13.6in Liquid Retina, 2560 x 1664' },
      { label: 'Weight', value: '1.24kg' },
      { label: 'Operating system', value: 'macOS' },
    ],
    images: [
      primary(unsplash('1611186871348-b1ce696e52c9', 1200), 'Silver Apple MacBook Air open on a clean light studio surface'),
      detailImages.laptops,
    ],
    featured: true,
    releasedAt: '2025-11-05',
  },
  {
    id: 'p08',
    slug: 'apple-macbook-pro-14',
    name: 'Apple MacBook Pro 14 (M4 Pro)',
    brand: 'Apple',
    category: 'laptops',
    price: 249900,
    stock: 'in-stock',
    badge: 'Featured',
    summary: 'A 14.2-inch Liquid Retina XDR workstation built for sustained creative workloads.',
    description:
      'Built around the 12-core M4 Pro chip and a 120Hz XDR display, the MacBook Pro 14 pairs sustained active cooling with Thunderbolt, HDMI and SDXC ports for video editing and engineering.',
    specs: [
      { label: 'Processor', value: 'Apple M4 Pro, 12-core CPU' },
      { label: 'Memory', value: '24GB unified memory' },
      { label: 'Storage', value: '512GB SSD' },
      { label: 'Display', value: '14.2in Liquid Retina XDR, 120Hz' },
      { label: 'Weight', value: '1.60kg' },
      { label: 'Operating system', value: 'macOS' },
    ],
    images: [
      primary(unsplash('1517336714731-489689fd1ca8', 1200), 'Apple MacBook Pro illuminated in studio blue and violet lighting'),
      detailImages.laptops,
    ],
    featured: true,
    releasedAt: '2025-12-02',
  },
  {
    id: 'p09',
    slug: 'asus-tuf-gaming-a15',
    name: 'ASUS TUF Gaming A15',
    brand: 'ASUS',
    category: 'gaming-laptops',
    price: 94990,
    stock: 'in-stock',
    badge: 'Featured',
    summary: 'A 144Hz RTX 4060 gaming machine engineered for high-frame-rate play and durability.',
    description:
      'The TUF Gaming A15 pairs an 8-core Ryzen 7 processor and RTX 4060 graphics with dual-fan thermal routing and a 144Hz Adaptive-Sync display built for demanding titles and creative rendering.',
    specs: [
      { label: 'Processor', value: 'AMD Ryzen 7 7735HS' },
      { label: 'Graphics', value: 'NVIDIA GeForce RTX 4060, 8GB' },
      { label: 'Memory', value: '16GB DDR5' },
      { label: 'Storage', value: '1TB NVMe SSD' },
      { label: 'Display', value: '15.6in IPS, 1920 x 1080, 144Hz' },
      { label: 'Weight', value: '2.2kg' },
    ],
    images: [
      primary(unsplash('1525547719571-a2d4ac8945e2', 1200), 'Gaming laptop keyboard lit with warm orange and blue backlighting'),
      detailImages['gaming-laptops'],
    ],
    featured: true,
    releasedAt: '2025-10-16',
  },
  {
    id: 'p10',
    slug: 'lenovo-legion-5-pro-16',
    name: 'Lenovo Legion 5 Pro 16',
    brand: 'Lenovo',
    category: 'gaming-laptops',
    price: 149990,
    stock: 'in-stock',
    summary: 'A 16-inch QHD+ 165Hz powerhouse with RTX 4070 graphics and 32GB DDR5.',
    description:
      'With a tall 16:10 2560 x 1600 165Hz screen, 32GB DDR5 memory and an RTX 4070 GPU, the Legion 5 Pro handles modern AAA titles at high detail while doubling as a portable 3D and dev rig.',
    specs: [
      { label: 'Processor', value: 'AMD Ryzen 7 8845HS' },
      { label: 'Graphics', value: 'NVIDIA GeForce RTX 4070, 8GB' },
      { label: 'Memory', value: '32GB DDR5' },
      { label: 'Storage', value: '1TB NVMe SSD' },
      { label: 'Display', value: '16in IPS, 2560 x 1600, 165Hz' },
      { label: 'Weight', value: '2.5kg' },
    ],
    images: [
      primary(unsplash('1611078489935-0cb964de46d6', 1200), 'Gaming laptop glowing with crisp display colour on a dark desk'),
      detailImages['gaming-laptops'],
    ],
    featured: true,
    releasedAt: '2026-02-27',
  },
  {
    id: 'p11',
    slug: 'hp-victus-16',
    name: 'HP Victus 16',
    brand: 'HP',
    category: 'gaming-laptops',
    price: 99990,
    stock: 'low-stock',
    summary: 'A 16.1-inch 144Hz RTX 4050 gaming laptop that focuses value on frame rate.',
    description:
      'Designed around a 16.1-inch 144Hz panel and dedicated RTX 4050 graphics, the HP Victus 16 delivers smooth 1080p gaming and solid thermal headroom in a clean chassis.',
    specs: [
      { label: 'Processor', value: 'Intel Core i5-13420H' },
      { label: 'Graphics', value: 'NVIDIA GeForce RTX 4050, 6GB' },
      { label: 'Memory', value: '16GB DDR5' },
      { label: 'Storage', value: '512GB NVMe SSD' },
      { label: 'Display', value: '16.1in IPS, 1920 x 1080, 144Hz' },
      { label: 'Weight', value: '2.3kg' },
    ],
    images: [
      primary(unsplash('1603302576837-37561b2e2302', 1200), 'Gaming laptop keyboard lit across a full backlit chassis'),
      detailImages['gaming-laptops'],
    ],
    releasedAt: '2025-08-07',
  },
  {
    id: 'p12',
    slug: 'acer-nitro-v-15',
    name: 'Acer Nitro V 15',
    brand: 'Acer',
    category: 'gaming-laptops',
    price: 79990,
    stock: 'in-stock',
    summary: 'A 165Hz RTX 4060 gaming notebook built for fast 1080p play and study.',
    description:
      'The Nitro V 15 combines a 13th-gen Core i7 processor, RTX 4060 graphics and a 165Hz matte screen inside a manageable 2.1kg footprint.',
    specs: [
      { label: 'Processor', value: 'Intel Core i7-13620H' },
      { label: 'Graphics', value: 'NVIDIA GeForce RTX 4060, 8GB' },
      { label: 'Memory', value: '16GB DDR5' },
      { label: 'Storage', value: '512GB NVMe SSD' },
      { label: 'Display', value: '15.6in IPS, 1920 x 1080, 165Hz' },
      { label: 'Weight', value: '2.1kg' },
    ],
    images: [
      primary(pexels(19055620, 1200), 'Gaming laptop open on a desk alongside mechanical keyboard and mouse'),
      detailImages['gaming-laptops'],
    ],
    releasedAt: '2026-01-18',
  },
  {
    id: 'p13',
    slug: 'dell-ultrasharp-27-4k',
    name: 'Dell UltraSharp 27 4K USB-C',
    brand: 'Dell',
    category: 'monitors',
    price: 55990,
    stock: 'in-stock',
    badge: 'Featured',
    summary: 'A 27-inch 4K IPS hub monitor delivering 90W USB-C power over a single cable.',
    description:
      'Calibrated for sharp text and colour consistency, the UltraSharp 27 features an ergonomic height/pivot stand and an integrated 90W USB-C hub to charge your laptop and drive 4K video together.',
    specs: [
      { label: 'Panel', value: '27in IPS, 3840 x 2160' },
      { label: 'Refresh rate', value: '60Hz' },
      { label: 'Colour', value: '99% sRGB' },
      { label: 'Ports', value: 'USB-C 90W, 2x HDMI, DisplayPort' },
      { label: 'Adjustment', value: 'Height, tilt, swivel, pivot' },
    ],
    images: [
      primary(unsplash('1527443224154-c4a3942d3acf', 1200), 'Clean white desktop monitor standing on a light desk'),
      detailImages.monitors,
    ],
    featured: true,
    releasedAt: '2025-05-20',
  },
  {
    id: 'p14',
    slug: 'lg-ultrawide-34',
    name: 'LG UltraWide 34 Curved',
    brand: 'LG',
    category: 'monitors',
    price: 46990,
    stock: 'in-stock',
    summary: 'A 34-inch 100Hz curved ultrawide built for side-by-side windows and timelines.',
    description:
      'With a 3440 x 1440 resolution and subtle 1800R curvature, the LG UltraWide 34 keeps code editors, spreadsheets and timelines visible simultaneously while powering a connected laptop via 90W USB-C.',
    specs: [
      { label: 'Panel', value: '34in IPS, 3440 x 1440' },
      { label: 'Refresh rate', value: '100Hz' },
      { label: 'Curve', value: '1800R' },
      { label: 'Ports', value: 'USB-C 90W, 2x HDMI, DisplayPort' },
      { label: 'Adjustment', value: 'Height, tilt' },
    ],
    images: [
      primary(unsplash('1616763355548-1b606f439f86', 1200), 'Wide curved monitor on a timber desk with dark backdrop'),
      detailImages.monitors,
    ],
    releasedAt: '2025-11-19',
  },
  {
    id: 'p15',
    slug: 'keychron-k2-pro',
    name: 'Keychron K2 Pro',
    brand: 'Keychron',
    category: 'keyboards',
    price: 9999,
    stock: 'in-stock',
    summary: 'A wireless 75% hot-swappable mechanical keyboard with QMK/VIA support.',
    description:
      'Compact enough to keep your mouse close while preserving dedicated function and arrow keys, the Keychron K2 Pro switches between three Bluetooth devices or connects over USB-C.',
    specs: [
      { label: 'Layout', value: '75%, 84 keys' },
      { label: 'Switches', value: 'Keychron K Pro Brown, hot-swappable' },
      { label: 'Connection', value: 'Bluetooth 5.1, USB-C' },
      { label: 'Battery', value: '4000mAh' },
      { label: 'Compatibility', value: 'macOS, Windows, Linux' },
    ],
    images: [
      primary(unsplash('1618384887929-16ec33fab9ef', 1200), 'Black 75% mechanical keyboard with orange accent keycaps'),
      detailImages.keyboards,
    ],
    releasedAt: '2025-09-25',
  },
  {
    id: 'p16',
    slug: 'apple-magic-keyboard',
    name: 'Apple Magic Keyboard',
    brand: 'Apple',
    category: 'keyboards',
    price: 10900,
    stock: 'in-stock',
    summary: 'A low-profile wireless scissor keyboard with full numeric keypad.',
    description:
      'Precision scissor-switch travel, anodized aluminium construction and weeks of battery endurance between USB-C charges make this a quiet desk companion for Mac workstations.',
    specs: [
      { label: 'Layout', value: 'Full size with numeric keypad' },
      { label: 'Connection', value: 'Bluetooth' },
      { label: 'Battery', value: 'Rechargeable, USB-C' },
      { label: 'Compatibility', value: 'macOS, iPadOS' },
      { label: 'Weight', value: '390g' },
    ],
    images: [
      primary(unsplash('1587829741301-dc798b83add3', 1200), 'Slim white wireless keyboard with full keypad on a desk'),
      detailImages.keyboards,
    ],
    releasedAt: '2025-02-12',
  },
  {
    id: 'p17',
    slug: 'logitech-mx-master-3s',
    name: 'Logitech MX Master 3S',
    brand: 'Logitech',
    category: 'mice',
    price: 9995,
    stock: 'in-stock',
    summary: 'Ergonomic 8000 DPI wireless mouse with MagSpeed electromagnetic scroll.',
    description:
      'Designed for long desk hours, the MX Master 3S pairs whisper-quiet switches and a machined steel scroll wheel with multi-device switching across up to three computers.',
    specs: [
      { label: 'Sensor', value: '8000 DPI' },
      { label: 'Buttons', value: '7 programmable' },
      { label: 'Connection', value: 'Bluetooth, Logi Bolt USB receiver' },
      { label: 'Battery', value: 'Up to 70 days' },
      { label: 'Weight', value: '141g' },
    ],
    images: [
      primary(unsplash('1527864550417-7fd91fc51a46', 1200), 'Sculpted graphite wireless ergonomic mouse on a plain surface'),
      detailImages.mice,
    ],
    featured: true,
    releasedAt: '2024-11-08',
  },
  {
    id: 'p18',
    slug: 'razer-deathadder-v3',
    name: 'Razer DeathAdder V3',
    brand: 'Razer',
    category: 'mice',
    price: 7999,
    stock: 'in-stock',
    summary: 'An ultralight 59g wired gaming mouse with a 30,000 DPI optical sensor.',
    description:
      'Refined for competitive precision, the DeathAdder V3 pairs an ergonomic shell at just 59 grams with optical switches and a supple braided cable for zero drag.',
    specs: [
      { label: 'Sensor', value: '30,000 DPI optical' },
      { label: 'Buttons', value: '5 programmable' },
      { label: 'Connection', value: 'USB-C wired' },
      { label: 'Weight', value: '59g' },
      { label: 'Cable', value: '1.8m flexible' },
    ],
    images: [
      primary(unsplash('1613141411244-0e4ac259d217', 1200), 'Lightweight black gaming mouse on a matte desk pad'),
      detailImages.mice,
    ],
    releasedAt: '2025-01-23',
  },
  {
    id: 'p19',
    slug: 'sony-wh-1000xm5',
    name: 'Sony WH-1000XM5',
    brand: 'Sony',
    category: 'headphones',
    price: 29990,
    stock: 'in-stock',
    summary: 'Adaptive multi-microphone noise cancelling headphones with 30-hour battery.',
    description:
      'Built for travel and open studios, the WH-1000XM5 isolates cabin and office noise cleanly while delivering balanced sound, clear call pickup and plush memory-foam earcups.',
    specs: [
      { label: 'Type', value: 'Over-ear, closed back' },
      { label: 'Noise cancelling', value: 'Adaptive, eight microphones' },
      { label: 'Battery', value: 'Up to 30 hours' },
      { label: 'Connection', value: 'Bluetooth 5.2, 3.5mm' },
      { label: 'Weight', value: '250g' },
    ],
    images: [
      primary(unsplash('1505740420928-5e560c06d30e', 1200), 'Matte black over-ear wireless headphones photographed overhead'),
      detailImages.headphones,
    ],
    releasedAt: '2025-06-11',
  },
  {
    id: 'p20',
    slug: 'apple-airpods-pro-2',
    name: 'Apple AirPods Pro 2 (USB-C)',
    brand: 'Apple',
    category: 'headphones',
    price: 24900,
    stock: 'in-stock',
    summary: 'Pocketable USB-C noise cancelling earbuds with adaptive transparency.',
    description:
      'AirPods Pro 2 seal comfortably with four silicone tip sizes, delivering strong active noise cancellation, adaptive audio and seamless switching across Mac, iPhone and iPad.',
    specs: [
      { label: 'Type', value: 'In-ear, silicone tips' },
      { label: 'Noise cancelling', value: 'Active, transparency mode' },
      { label: 'Battery', value: 'Up to 6 hours, 30 with case' },
      { label: 'Connection', value: 'Bluetooth 5.3' },
      { label: 'Case', value: 'USB-C, wireless charging' },
    ],
    images: [
      primary(unsplash('1590658268037-6bf12165a8df', 1200), 'White wireless earbuds beside their compact charging case'),
      detailImages.headphones,
    ],
    releasedAt: '2025-09-18',
  },
  {
    id: 'p21',
    slug: 'sandisk-extreme-ssd-1tb',
    name: 'SanDisk Extreme Portable SSD 1TB',
    brand: 'SanDisk',
    category: 'storage',
    price: 9999,
    stock: 'in-stock',
    summary: 'Rugged 1050MB/s NVMe pocket SSD built for editing and fast transfers.',
    description:
      'Fast enough to edit high-bitrate video directly from the drive, this IP65-rated 1TB NVMe SSD slips into any pocket and connects straight over USB-C.',
    specs: [
      { label: 'Capacity', value: '1TB' },
      { label: 'Read speed', value: 'Up to 1050MB/s' },
      { label: 'Interface', value: 'USB 3.2 Gen 2, USB-C' },
      { label: 'Durability', value: 'IP65, 2m drop tested' },
      { label: 'Weight', value: '38g' },
    ],
    images: [
      primary(pexels(5335964, 1200), 'SanDisk Extreme Portable SSD resting beside a silver laptop'),
      detailImages.storage,
    ],
    releasedAt: '2025-04-02',
  },
  {
    id: 'p22',
    slug: 'wd-my-passport-ssd-2tb',
    name: 'WD My Passport SSD 2TB',
    brand: 'WD',
    category: 'storage',
    price: 14999,
    stock: 'in-stock',
    summary: 'A slim 2TB metal NVMe drive with hardware AES-256 encryption.',
    description:
      'Compact and bus-powered, the 2TB My Passport SSD pairs fast NVMe transfer rates with a durable metal shell for project archives and media libraries.',
    specs: [
      { label: 'Capacity', value: '2TB' },
      { label: 'Read speed', value: 'Up to 1050MB/s' },
      { label: 'Interface', value: 'USB 3.2 Gen 2, USB-C' },
      { label: 'Durability', value: '1.98m drop tested' },
      { label: 'Weight', value: '45g' },
    ],
    images: [
      primary(pexels(15882042, 1200), 'Slim metallic portable SSD connected via USB-C cable'),
      detailImages.storage,
    ],
    releasedAt: '2025-08-21',
  },
  {
    id: 'p28',
    slug: 'seagate-backup-plus-hdd-2tb',
    name: 'Seagate Portable Hard Drive 2TB',
    brand: 'Seagate',
    category: 'storage',
    price: 6499,
    stock: 'in-stock',
    summary: 'High-capacity 2TB portable USB 3.0 hard drive for automatic system backups.',
    description:
      'Designed for dependable cold storage, full-system backups and large media archives, this slim 2TB portable HDD runs straight off a single USB cable with zero external power brick.',
    specs: [
      { label: 'Capacity', value: '2TB' },
      { label: 'Drive type', value: '2.5-inch portable HDD' },
      { label: 'Interface', value: 'USB 3.2 Gen 1 (USB-A & USB-C adapter)' },
      { label: 'Compatibility', value: 'Windows, macOS' },
      { label: 'Weight', value: '130g' },
    ],
    images: [
      primary(pexels(5951759, 1200), 'Brushed silver portable external hard drive connected to a laptop'),
      detailImages.storage,
    ],
    releasedAt: '2026-01-24',
  },
  {
    id: 'p23',
    slug: 'anker-555-usb-c-hub',
    name: 'Anker 555 USB-C Hub',
    brand: 'Anker',
    category: 'accessories',
    price: 5999,
    stock: 'in-stock',
    badge: 'Featured',
    summary: 'An 8-in-1 aluminium USB-C hub with 4K 60Hz HDMI, Ethernet and 100W PD.',
    description:
      'Expand a single laptop USB-C port into 4K60 HDMI, Gigabit Ethernet, 10Gbps USB-A/USB-C data ports, SD/microSD slots and up to 85W pass-through charging.',
    specs: [
      { label: 'Ports', value: 'HDMI 4K60, 2x USB-A, USB-C data, Ethernet, SD, microSD' },
      { label: 'Power delivery', value: 'Up to 100W input / 85W pass-through' },
      { label: 'Connection', value: 'USB-C' },
      { label: 'Body', value: 'Anodized aluminium' },
    ],
    images: [
      primary(pexels(20076003, 1200), 'Compact black multiport USB-C hub on a clean studio background'),
      detailImages.accessories,
    ],
    featured: true,
    releasedAt: '2025-07-09',
  },
  {
    id: 'p24',
    slug: 'techworld-7-port-usb-hub',
    name: 'TechWorld 7-Port USB Hub',
    brand: 'TechWorld',
    category: 'accessories',
    price: 2499,
    stock: 'in-stock',
    summary: 'A powered 7-port USB 3.0 desktop hub for keyboards, drives and peripherals.',
    description:
      'Seven dedicated USB 3.0 ports inside a solid metal housing with an included power adapter so external drives and audio interfaces stay stable under full load.',
    specs: [
      { label: 'Ports', value: '7x USB-A 3.0' },
      { label: 'Power', value: '12V input, adapter included' },
      { label: 'Transfer', value: 'Up to 5Gbps' },
      { label: 'Body', value: 'Aluminium' },
    ],
    images: [
      primary(pexels(10359906, 1200), 'Seven-port aluminium USB hub plugged into peripherals on a wooden desk'),
      detailImages.accessories,
    ],
    releasedAt: '2025-05-01',
  },
  {
    id: 'p25',
    slug: 'techworld-aluminium-laptop-stand',
    name: 'TechWorld Aluminium Laptop Stand',
    brand: 'TechWorld',
    category: 'accessories',
    price: 3499,
    stock: 'in-stock',
    summary: 'A raised machined aluminium stand that lifts screens 14cm to eye level.',
    description:
      'Raising your laptop display 14cm improves posture and airflow while leaving clean desk space underneath for an external mechanical keyboard and mouse.',
    specs: [
      { label: 'Material', value: 'Anodized aluminium with silicone pads' },
      { label: 'Fits', value: 'Laptops from 13 to 16 inches' },
      { label: 'Height', value: '14cm elevation' },
      { label: 'Weight', value: '820g' },
    ],
    images: [
      primary(pexels(4792712, 1200), 'Laptop resting on an elevated silver aluminium stand at a desk'),
      detailImages.accessories,
    ],
    releasedAt: '2025-10-03',
  },
  {
    id: 'p29',
    slug: 'techworld-dual-fan-cooling-pad',
    name: 'TechWorld Dual-Fan Cooling Pad',
    brand: 'TechWorld',
    category: 'accessories',
    price: 2999,
    stock: 'in-stock',
    summary: 'A low-noise dual-fan mesh cooling pad with angled ergonomic tilt for laptops.',
    description:
      'Built for gaming sessions and heavy rendering workloads, dual high-airflow 125mm fans pull heat cleanly away from laptop intakes over a perforated metal mesh deck powered by USB.',
    specs: [
      { label: 'Fans', value: 'Dual 125mm quiet-bearing fans' },
      { label: 'Airflow', value: 'Up to 65 CFM with fan-speed dial' },
      { label: 'Compatibility', value: '13 to 17.3-inch laptops' },
      { label: 'Power', value: 'USB pass-through port included' },
      { label: 'Weight', value: '680g' },
    ],
    images: [
      primary(
        commons('thumb/1/14/Laptop_cooler.JPG/1280px-Laptop_cooler.JPG'),
        'Perforated dual-fan laptop cooling pad photographed straight on',
      ),
      detailImages.accessories,
    ],
    releasedAt: '2026-02-04',
  },
  {
    id: 'p26',
    slug: 'techworld-everyday-backpack-22l',
    name: 'TechWorld Everyday Backpack 22L',
    brand: 'TechWorld',
    category: 'accessories',
    price: 4999,
    stock: 'in-stock',
    summary: 'A 22-litre weather-resistant commuter backpack with a suspended 16-inch sleeve.',
    description:
      'Designed around daily carry, this 22L pack organizes a 16-inch laptop, charger brick, cables and headphones in separate padded compartments with a structured base.',
    specs: [
      { label: 'Capacity', value: '22 litres' },
      { label: 'Laptop sleeve', value: 'Fits up to 16 inches' },
      { label: 'Material', value: 'Recycled polyester, water-resistant' },
      { label: 'Weight', value: '900g' },
    ],
    images: [
      primary(unsplash('1553062407-98eeb64c6a62', 1200), 'Structured navy commuter laptop backpack standing against a pale wall'),
      detailImages.accessories,
    ],
    releasedAt: '2025-09-12',
  },
  {
    id: 'p27',
    slug: 'techworld-studio-webcam-4k',
    name: 'TechWorld Studio Webcam 4K',
    brand: 'TechWorld',
    category: 'accessories',
    price: 7999,
    stock: 'out-of-stock',
    summary: 'A wide-angle 4K USB-C webcam with dual microphones and privacy cover.',
    description:
      'Equipped with a sharp glass lens, fast autofocus and balanced low-light exposure, this studio webcam clips cleanly onto thin monitor bezels or standard tripods.',
    specs: [
      { label: 'Resolution', value: '4K at 30fps, 1080p at 60fps' },
      { label: 'Field of view', value: '90 degrees' },
      { label: 'Focus', value: 'Autofocus' },
      { label: 'Privacy', value: 'Integrated lens cover' },
      { label: 'Connection', value: 'USB-C' },
    ],
    images: [
      primary(
        commons('thumb/5/55/Webcam_01.jpg/1280px-Webcam_01.jpg'),
        'Widescreen studio USB webcam with glass lens mounted on a stand',
      ),
      primary(
        commons('thumb/7/7f/Webcam_on_computer_screen.jpg/1280px-Webcam_on_computer_screen.jpg'),
        'USB webcam clipped neatly onto the top bezel of a desktop monitor',
      ),
    ],
    releasedAt: '2026-01-30',
  },
  ...(extraProducts as Product[]),
]

export { products }

const productBySlugMap = new Map(products.map((product) => [product.slug, product]))
const productByIdMap = new Map(products.map((product) => [product.id, product]))

export const categories: Category[] = [
  {
    id: 'laptops',
    name: 'Laptops',
    shortName: 'Laptops',
    description: 'Ultraportables and everyday workstations built for clarity and sustained focus.',
    image: categoryImages.laptops,
    mood: 'tall',
  },
  {
    id: 'gaming-laptops',
    name: 'Gaming Laptops',
    shortName: 'Gaming',
    description: 'High-refresh displays and dedicated GPUs engineered for high frame rates.',
    image: categoryImages['gaming-laptops'],
    mood: 'wide',
  },
  {
    id: 'monitors',
    name: 'Monitors',
    shortName: 'Monitors',
    description: '4K and ultrawide IPS panels with one-cable USB-C laptop charging.',
    image: categoryImages.monitors,
    mood: 'regular',
  },
  {
    id: 'keyboards',
    name: 'Keyboards',
    shortName: 'Keyboards',
    description: 'Hot-swappable mechanical and low-profile boards built for long sessions.',
    image: categoryImages.keyboards,
    mood: 'regular',
  },
  {
    id: 'mice',
    name: 'Mice',
    shortName: 'Mice',
    description: 'Ergonomic wireless tools and ultralight precision mice for desk and play.',
    image: categoryImages.mice,
    mood: 'regular',
  },
  {
    id: 'headphones',
    name: 'Headphones',
    shortName: 'Headphones',
    description: 'Adaptive noise-cancelling over-ears and pocketable earbuds for focus.',
    image: categoryImages.headphones,
    mood: 'regular',
  },
  {
    id: 'storage',
    name: 'Storage Devices',
    shortName: 'Storage',
    description: 'High-speed pocket NVMe SSDs and multi-terabyte portable hard drives.',
    image: categoryImages.storage,
    mood: 'regular',
  },
  {
    id: 'accessories',
    name: 'Laptop Accessories',
    shortName: 'Accessories',
    description: 'USB-C hubs, cooling pads, stands, backpacks and 4K webcams for your setup.',
    image: categoryImages.accessories,
    mood: 'wide',
  },
]

const categoryByIdMap = new Map(categories.map((category) => [category.id, category]))

const categoryCountsMap = new Map<string, number>()
for (const product of products) {
  categoryCountsMap.set(product.category, (categoryCountsMap.get(product.category) ?? 0) + 1)
}

export const brands = Array.from(new Set(products.map((product) => product.brand))).sort()

export function getProduct(slug: string): Product | undefined {
  return productBySlugMap.get(slug)
}

export function getProductById(id: string): Product | undefined {
  return productByIdMap.get(id)
}

export function getCategory(id: string): Category | undefined {
  return categoryByIdMap.get(id as Category['id'])
}

export function categoryCount(id: string): number {
  return categoryCountsMap.get(id) ?? 0
}

export function relatedProducts(product: Product, limit = 4): Product[] {
  const sameCategory = products.filter(
    (candidate) => candidate.category === product.category && candidate.id !== product.id,
  )
  if (sameCategory.length >= limit) return sameCategory.slice(0, limit)
  const sameBrand = products.filter(
    (candidate) =>
      candidate.brand === product.brand &&
      candidate.id !== product.id &&
      !sameCategory.some((item) => item.id === candidate.id),
  )
  return [...sameCategory, ...sameBrand].slice(0, limit)
}
