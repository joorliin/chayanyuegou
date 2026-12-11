export interface User {
  id: string;
  name: string;
  balance: number;
  partnerId: string | null;
  invite: string;
  openid?: string;
  lastClaim: string;
  lastSeen: string;
  createdAt: string;
}
export interface Category {
  id: string;
  name: string;
  subtitle: string;
  sort: number;
  active: boolean;
}
export interface Product {
  id: string;
  categoryId: string;
  name: string;
  subtitle: string;
  description: string;
  price: number;
  stock: number;
  limit: number;
  sort: number;
  active: boolean;
  art: string;
  tag: string;
}
export interface Order {
  id: string;
  userId: string;
  partnerId: string;
  status: 'pending' | 'accepted' | 'completed' | 'cancelled';
  total: number;
  note: string;
  requestId: string;
  fingerprint: string;
  createdAt: string;
  updatedAt: string;
  items: { productId: string; categoryId: string; name: string; price: number; quantity: number }[];
}
export interface Coupon {
  id: string;
  userId: string;
  partnerId: string;
  orderId: string;
  name: string;
  status: 'available' | 'used';
  createdAt: string;
  usedAt?: string;
}
export interface Entry {
  id: string;
  kind: 'wish' | 'blessing' | 'vent';
  userId: string;
  partnerId: string;
  text: string;
  createdAt: string;
  resolved: boolean;
  reactions: string[];
}
export interface Event {
  id: string;
  userId: string;
  partnerId?: string;
  text: string;
  createdAt: string;
  delta?: number;
  orderId?: string;
}
export interface State {
  users: User[];
  categories: Category[];
  products: Product[];
  orders: Order[];
  coupons: Coupon[];
  entries: Entry[];
  events: Event[];
  logs: { id: string; action: string; target: string; detail: string; createdAt: string }[];
  config: {
    name: string;
    announcement: string;
    dailyCoins: number;
    initialCoins: number;
    maintenance: boolean;
  };
}
