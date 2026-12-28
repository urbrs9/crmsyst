/**
 * The single account of the store owner/administrator. There is no staff/role model:
 * the registered user has full access to every function of the system.
 */
export interface UserAccount {
  id: string;
  name: string;
  /** Email or login, stored lower-cased and trimmed. */
  login: string;
  /** Salted hash of the password (see lib/auth.ts). */
  passwordHash?: string;
  /**
   * Plain password of an account saved by an older version. Replaced by `passwordHash`
   * on the first successful login and never written for new accounts.
   */
  legacyPassword?: string;
  /** Demo account: the login screen shows the public demo credentials. */
  isDemo?: boolean;
  /** Security question for password recovery (the text itself is not secret). */
  securityQuestion?: string;
  /** Salted SHA-256 of the normalised answer. */
  securityAnswerHash?: string;
  /** Salted SHA-256 of the recovery key (XXXX-XXXX-XXXX-XXXX). */
  recoveryKeyHash?: string;
  recoveryKeyCreatedAt?: number;
  createdAt: number;
}

/** What is kept about the signed-in user during a session (no credentials). */
export interface SessionUser {
  id: string;
  name: string;
  login: string;
}

export interface StoreProfile {
  id: string;
  name: string;
  currency: string;
  address: string;
  city: string;
  taxRate: number;
  /** Payment-acquiring commission for non-cash payments, % (used for net profit). */
  commissionRate: number;
  /** Birthday greeting copied by «Привітати»; placeholders {ім’я}, {повне ім’я}, {магазин}. Empty = default text. */
  greetingTemplate?: string;
  /** Image of the shop's payment QR code (data URL), shown to the buyer for «Переказ за QR-кодом». */
  paymentQr?: string;
  /** Paper for «Товарний чек»: A4 (default) or an 80 mm receipt roll. */
  receiptFormat?: 'a4' | '80mm';
}

export type Category = 'Одяг' | 'Взуття' | 'Аксесуари';

export interface ProductVariant {
  id: string;
  size: string;
  color: string;
  quantity: number;
  /** EAN-13 / EAN-8 / UPC-A or a factory Code 128 value; unique across the whole stock. */
  barcode?: string;
}

export interface Product {
  id: string;
  sku: string;
  name: string;
  category: Category;
  /** Kind of item inside the category (see SUBCATEGORIES in lib/inventory.ts). Required for clothing. */
  subcategory?: string;
  brand: string;
  costPrice: number;
  retailPrice: number;
  discountPercent: number;
  photos: string[]; // base64 strings or URLs
  variants: ProductVariant[];
  createdAt: number;
}

/** Where the customer buys: in the store or via online orders with delivery. */
export type PurchaseChannel = 'offline' | 'online';

export interface Customer {
  id: string;
  name: string;
  channel: PurchaseChannel;
  /** Delivery destination for online orders (city, carrier/branch or address); empty for offline. */
  deliveryInfo: string;
  /** Normalised phone, e.g. +380671234567. */
  phone: string;
  email: string;
  /** Personal discount, % (informational until POS applies it). */
  discountPercent: number;
  note: string;
  /** "YYYY-MM-DD", or "--MM-DD" when the year is unknown (see lib/birthdays.ts). */
  birthday?: string;
  createdAt: number;
}

export type SaleStatus = 'completed' | 'refunded' | 'partial_refund';
/** Ways a part of a sale can be paid. */
export type PaymentMethod = 'cash' | 'card' | 'qr' | 'certificate';
/** Summary type of a sale: the single method used, or 'mixed' (several; old sales may have 'mixed' without a split). */
export type PaymentType = PaymentMethod | 'mixed';

export interface PaymentPart {
  method: PaymentMethod;
  /** Amount applied to this sale (for a certificate: at most its face value). */
  amount: number;
  /** Gift certificate used for this part. */
  certificateId?: string;
}

export interface SaleItem {
  productId: string;
  variantId: string;
  name: string;
  size: string;
  color: string;
  quantity: number;
  /** Unit retail price at time of sale (before discount). */
  price: number;
  /** Discount percent applied to this line (0–100). */
  discount: number;
  /** Unit purchase cost at time of sale; falls back to the product's current costPrice when absent. */
  costPrice?: number;
  /** Units returned from this line (for partial refunds). Fully refunded sales count all units. */
  refundedQuantity?: number;
}

export interface Sale {
  id: string;
  items: SaleItem[];
  totalAmount: number;
  paymentType: PaymentType;
  /** How the sale was paid; parts add up to totalAmount. Absent in sales saved by older versions. */
  payments?: PaymentPart[];
  /** User who made the sale (the signed-in account). */
  userId?: string;
  /** Linked customer, if any. */
  customerId?: string;
  timestamp: number;
  status: SaleStatus;
  orderNumber: string;
  /** When the (last) refund was made. Refunds are booked on this date; falls back to `timestamp`. */
  refundedAt?: number;
}

export type CertificateStatus = 'active' | 'used' | 'void';

/** Gift certificate: a prepaid single-use voucher with a 4-digit number from the paper form. */
export interface GiftCertificate {
  id: string;
  /** "0001"–"9999", unique. */
  number: string;
  /** Face value. */
  nominal: number;
  status: CertificateStatus;
  soldAt: number;
  /** How the certificate itself was paid (cash, card, QR). */
  payments: PaymentPart[];
  /** Buyer, if chosen. */
  customerId?: string;
  userId?: string;
  /** Sale it paid for, when used. */
  usedSaleId?: string;
  usedAt?: number;
  /** Part of the face value applied to that sale; the rest is lost (single use). */
  usedAmount?: number;
  voidReason?: string;
  voidedAt?: number;
}

export interface CashRegisterSession {
  id: string;
  startTime: number;
  endTime?: number;
  startingBalance: number;
  closingBalance?: number;
  sales: string[]; // Sale IDs
}

export interface AppData {
  store: StoreProfile | null;
  /** The registered owner account (null until the store is registered). */
  user: UserAccount | null;
  /** Active session; null after "Вийти" — store, user and data stay. */
  currentUser: SessionUser | null;
  products: Product[];
  customers: Customer[];
  sales: Sale[];
  /** Gift certificates (absent in data of older versions → empty). */
  certificates: GiftCertificate[];
  sessions: CashRegisterSession[];
}
