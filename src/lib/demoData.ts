import type { AppData, Customer, GiftCertificate, Product, Sale, SaleItem, StoreProfile, UserAccount } from '../types/store';
import { generateId } from './utils';
import { hashPassword, toSessionUser } from './auth';
import { generateEan13 } from './barcode';

/** Demo owner account; its public credentials are shown on the login screen (never stored in plain text). */
export const DEMO_LOGIN = 'demo';
export const DEMO_PASSWORD = 'demo123';
const DEMO_USER_ID = 'user-demo';

export async function createDemoUser(): Promise<UserAccount> {
  return {
    id: DEMO_USER_ID, name: 'Олександр Демо', login: DEMO_LOGIN, isDemo: true, createdAt: Date.now(),
    passwordHash: await hashPassword(DEMO_PASSWORD, DEMO_USER_ID),
  };
}

export function createDemoStore(): StoreProfile {
  return { id: 'store-demo', name: 'Мій Модний Магазин', currency: 'UAH', address: 'вул. Хрещатик, 1', city: 'Київ', taxRate: 20, commissionRate: 1.5 };
}

/** Builds fresh demo customers (new ids every call). */
export function createDemoCustomers(): Customer[] {
  const now = Date.now();
  const c = (name: string, phone: string, email: string, discountPercent: number, note: string, daysAgo: number, deliveryInfo = '', birthday?: string): Customer => ({
    id: generateId(), name, phone, email, discountPercent, note, createdAt: now - daysAgo * 86_400_000,
    channel: deliveryInfo ? 'online' : 'offline', deliveryInfo, ...(birthday ? { birthday } : {}),
  });
  /** Birthday `inDays` days from today, so the demo always has someone to congratulate. */
  const bd = (inDays: number, year?: number) => {
    const d = new Date(now);
    d.setDate(d.getDate() + inDays);
    const p = (n: number) => String(n).padStart(2, '0');
    // 29 February needs a leap birth year.
    const y = year !== undefined && d.getMonth() === 1 && d.getDate() === 29 ? year - (year % 4) : year;
    return `${y === undefined ? '--' : `${y}-`}${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  };
  return [
    c('Олена Коваль', '+380671234567', 'olena.koval@gmail.com', 5, 'Постійна клієнтка, взуття 38', 58, '', bd(0, 1991)),
    c('Андрій Шевчук', '+380501112233', '', 0, '', 45, 'Львів, Нова пошта №12', bd(1, 1987)),
    c('Марія Бондар', '+380937654321', 'maria.b@ukr.net', 10, 'VIP, повідомляти про нові колекції', 40, '', bd(0)),
    c('Ігор Мельник', '+380661234000', '', 0, 'Розмір одягу L', 20, 'Одеса, Укрпошта 65000, вул. Дерибасівська, 10', bd(3, 1979)),
    c('Софія Ткаченко', '+380981230099', 'sofia.t@gmail.com', 0, '', 3, 'Харків, Meest, відділення 7', bd(6)),
    c('Тарас Литвин', '+380631115577', '', 0, 'Любить класичні сорочки', 30, '', bd(12, 1995)),
    c('Ірина Савчук', '+380955550101', '', 0, '', 12),
  ];
}

const v = (size: string, color: string, quantity: number) => ({ id: generateId(), size, color, quantity });

/** Builds a fresh copy of demo products (new ids and objects every call). */
export function createDemoProducts(): Product[] {
  const now = Date.now();
  return [
    {
      id: generateId(),
      sku: 'SH-001',
      name: 'Кеди Canvas Classic',
      category: 'Взуття',
      brand: 'UrbanStep',
      costPrice: 800,
      retailPrice: 1500,
      discountPercent: 0,
      photos: [],
      variants: [v('41', 'Чорний', 3), v('42', 'Чорний', 10), v('43', 'Чорний', 5), v('42', 'Білий', 0)],
      createdAt: now,
    },
    {
      id: generateId(),
      sku: 'HD-002',
      name: 'Худі "Оверсайз" Графіт',
      category: 'Одяг',
      subcategory: 'Светри',
      brand: 'CozyLook',
      costPrice: 600,
      retailPrice: 1200,
      discountPercent: 10,
      photos: [],
      variants: [v('L', 'Сірий', 15), v('XL', 'Сірий', 8)],
      createdAt: now - 1000,
    },
    {
      id: generateId(),
      sku: 'JN-003',
      name: 'Джинси Straight Fit',
      category: 'Одяг',
      subcategory: 'Джинси',
      brand: 'DenimLab',
      costPrice: 950,
      retailPrice: 1400,
      discountPercent: 25,
      photos: [],
      variants: [v('M', 'Синій', 2), v('L', 'Синій', 1)],
      createdAt: now - 2000,
    },
    {
      id: generateId(),
      sku: 'BT-004',
      name: 'Черевики Chelsea',
      category: 'Взуття',
      brand: 'NordWalk',
      costPrice: 1700,
      retailPrice: 2200,
      discountPercent: 30,
      photos: [],
      variants: [v('40', 'Коричневий', 0), v('41', 'Коричневий', 0)],
      createdAt: now - 3000,
    },
    {
      id: generateId(),
      sku: 'DR-006',
      name: 'Сукня-сорочка льняна',
      category: 'Одяг',
      subcategory: 'Сукні',
      brand: 'LinenDay',
      costPrice: 900,
      retailPrice: 1850,
      discountPercent: 0,
      photos: [],
      variants: [v('S', 'Бежевий', 4), v('M', 'Бежевий', 6), v('L', 'Оливковий', 3)],
      createdAt: now - 3500,
    },
    {
      id: generateId(),
      sku: 'TS-007',
      name: 'Футболка базова',
      category: 'Одяг',
      subcategory: 'Футболки',
      brand: 'CozyLook',
      costPrice: 220,
      retailPrice: 490,
      discountPercent: 0,
      photos: [],
      variants: [v('S', 'Білий', 10), v('M', 'Білий', 12), v('M', 'Чорний', 9), v('L', 'Чорний', 0)],
      createdAt: now - 3700,
    },
    {
      id: generateId(),
      sku: 'AC-005',
      name: 'Шкіряний ремінь',
      category: 'Аксесуари',
      brand: 'UrbanStep',
      costPrice: 250,
      retailPrice: 690,
      discountPercent: 0,
      photos: [],
      variants: [v('One size', 'Чорний', 12)],
      createdAt: now - 4000,
    },
  ];
}

/** Small deterministic PRNG so demo history looks the same after every reset. */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Mostly card, then cash and QR transfers; some sales split between cash and card. */
function demoPayment(roll: number, split: number, total: number): Pick<Sale, 'paymentType' | 'payments'> {
  const one = (method: 'cash' | 'card' | 'qr') => ({ paymentType: method, payments: [{ method, amount: total }] });
  if (roll < 0.55) return one('card');
  if (roll < 0.77) return one('cash');
  if (roll < 0.9) return one('qr');
  const cash = Math.max(100, Math.min(total - 100, Math.round((total * (0.3 + split * 0.4)) / 100) * 100));
  if (cash <= 0 || cash >= total) return one('card');
  return { paymentType: 'mixed', payments: [{ method: 'cash', amount: cash }, { method: 'card', amount: Math.round((total - cash) * 100) / 100 }] };
}

/** Relative demand per weekday, index 0 = Sunday. */
const WEEKDAY_DEMAND = [1.3, 0.75, 0.85, 0.9, 1.0, 1.2, 1.55];

/**
 * Generates a plausible sales history for the given products: ~`days` days back up to now,
 * with weekly seasonality, a mild upward trend and a few full/partial refunds.
 * The last product in the list is intentionally never sold (shows up as "no movement").
 */
export function generateDemoSales(
  products: Product[],
  customerIds: string[] = [],
  userId?: string,
  days = 60,
  now = Date.now(),
  seed = 42
): Sale[] {
  const sellable = products.filter(p => p.variants.length > 0).slice(0, Math.max(1, products.length - 1));
  if (sellable.length === 0) return [];
  const rnd = mulberry32(seed);
  // Separate stream for customer links, so the sales themselves don't depend on the customer list.
  const rndCustomer = mulberry32(seed + 1);
  const pickCustomer = () =>
    customerIds.length && rndCustomer() < 0.45 ? customerIds[Math.floor(rndCustomer() * customerIds.length)] : undefined;
  const pick = <T,>(arr: T[]) => arr[Math.floor(rnd() * arr.length)];
  const weights = sellable.map((_, i) => 1 / (i + 1)); // earlier products sell more
  const wSum = weights.reduce((a, b) => a + b, 0);
  const pickProduct = () => {
    let r = rnd() * wSum;
    for (let i = 0; i < sellable.length; i++) if ((r -= weights[i]) <= 0) return sellable[i];
    return sellable[sellable.length - 1];
  };

  const sales: Sale[] = [];
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  let order = 1001;

  for (let back = days; back >= 0; back--) {
    const day = new Date(today);
    day.setDate(day.getDate() - back);
    const trend = 0.75 + 0.5 * ((days - back) / days); // demand grows ~65% over the period
    const expected = 3.2 * trend * WEEKDAY_DEMAND[day.getDay()];
    let ordersToday = Math.max(0, Math.round(expected + (rnd() - 0.5) * 2.5));
    if (back === 0) ordersToday = Math.round(ordersToday * Math.min(1, (now - day.getTime()) / (12 * 3600 * 1000))); // today is partial

    for (let o = 0; o < ordersToday; o++) {
      const ts = day.getTime() + (10 + rnd() * 10) * 3600 * 1000;
      if (ts > now) continue;
      const lines = rnd() < 0.7 ? 1 : rnd() < 0.8 ? 2 : 3;
      const items: SaleItem[] = [];
      for (let l = 0; l < lines; l++) {
        const p = pickProduct();
        const v = pick(p.variants);
        const existing = items.find(i => i.variantId === v.id);
        if (existing) {
          existing.quantity++;
          continue;
        }
        items.push({
          productId: p.id, variantId: v.id, name: p.name, size: v.size, color: v.color,
          quantity: 1, price: p.retailPrice, discount: p.discountPercent, costPrice: p.costPrice,
        });
      }
      const roll = rnd();
      let status: Sale['status'] = 'completed';
      if (roll < 0.03) status = 'refunded';
      else if (roll < 0.06 && items.length > 1) {
        status = 'partial_refund';
        items[0].refundedQuantity = 1;
      }
      const totalAmount = Math.round(items.reduce((a, i) => a + i.price * (1 - i.discount / 100) * i.quantity, 0) * 100) / 100;
      // Returns usually happen a few days after the purchase (never in the future).
      const refundedAt = status === 'completed' ? undefined : Math.round(Math.min(now, ts + (0.2 + rnd() * 4) * 24 * 3600 * 1000));
      sales.push({
        refundedAt,
        id: generateId(),
        items,
        totalAmount,
        ...demoPayment(rnd(), rnd(), totalAmount),
        userId,
        customerId: pickCustomer(),
        timestamp: Math.round(ts),
        status,
        orderNumber: `#${order++}`,
      });
    }
  }
  return sales;
}

/**
 * A few gift certificates: two active, one used to pay for a recent sale (cheaper than its face value, so part
 * of it is lost — single use), one voided. The used one rewrites that sale's payment.
 */
export function createDemoCertificates(sales: Sale[], customerIds: string[], userId?: string, now = Date.now()): Pick<AppData, 'sales' | 'certificates'> {
  const day = 86_400_000;
  const certs: GiftCertificate[] = [
    { id: generateId(), number: '0101', nominal: 1000, status: 'active', soldAt: now - 10 * day, payments: [{ method: 'cash', amount: 1000 }], customerId: customerIds[2], userId },
    { id: generateId(), number: '0102', nominal: 3000, status: 'active', soldAt: now - 3 * day, payments: [{ method: 'card', amount: 3000 }], userId },
    { id: generateId(), number: '0033', nominal: 5000, status: 'void', soldAt: now - 20 * day, payments: [{ method: 'card', amount: 5000 }], userId, voidReason: 'Бланк зіпсовано під час заповнення', voidedAt: now - 20 * day + 600_000 },
  ];
  const target = [...sales].reverse().find(s => s.status === 'completed' && s.totalAmount >= 300 && s.totalAmount < 1000 && now - s.timestamp > day);
  if (!target) return { sales, certificates: certs };
  const used: GiftCertificate = {
    id: generateId(), number: '0057', nominal: 1000, status: 'used', soldAt: target.timestamp - 15 * day, payments: [{ method: 'qr', amount: 1000 }],
    customerId: target.customerId, userId, usedSaleId: target.id, usedAt: target.timestamp, usedAmount: target.totalAmount,
  };
  return {
    sales: sales.map(s => (s.id === target.id ? { ...s, paymentType: 'certificate', payments: [{ method: 'certificate', amount: s.totalAmount, certificateId: used.id }] } : s)),
    certificates: [...certs, used],
  };
}

/** Demo catalogue (products, customers, sales) that can be loaded into any store without touching the store or user. */
export function createDemoCatalog(userId?: string): Pick<AppData, 'products' | 'customers' | 'sales' | 'certificates'> {
  // Deterministic EAN-13 codes; the jeans (JN-003) are left without codes to demo "Згенерувати для всіх".
  const rnd = mulberry32(7);
  const taken = new Set<string>();
  const products = createDemoProducts().map(p =>
    p.sku === 'JN-003' ? p : { ...p, variants: p.variants.map(v => ({ ...v, barcode: generateEan13(taken, rnd) })) }
  );
  const customers = createDemoCustomers();
  const sales = generateDemoSales(products, customers.map(c => c.id), userId);
  return { products, customers, ...createDemoCertificates(sales, customers.map(c => c.id), userId) };
}

/** A complete demo workspace (store + demo user signed in). */
export async function createDemoWorkspace(): Promise<AppData> {
  const user = await createDemoUser();
  return {
    store: createDemoStore(),
    user,
    currentUser: toSessionUser(user),
    ...createDemoCatalog(user.id),
    sessions: [],
  };
}
