export const ACCOUNT_NAV = [
  { href: '/account', label: 'My orders', hint: 'Track, return or cancel', icon: 'package' },
  { href: '/account/profile', label: 'My profile', hint: 'Name, mobile number', icon: 'user' },
  { href: '/account/addresses', label: 'Saved addresses', hint: 'Home, work and more', icon: 'pin' },
  { href: '/account/payments', label: 'Payment methods', hint: 'UPI IDs and cards', icon: 'card' },
  { href: '/account/settings', label: 'Settings', hint: 'Password and security', icon: 'gear' },
];

export const initials = (name = '') => name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('') || '?';
