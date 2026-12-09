import { CardIcon, GearIcon, PackageIcon, PinIcon, UserIcon } from '@/components/Icons';

export const ACCOUNT_NAV = [
  { href: '/account', label: 'My orders', hint: 'Track, return or cancel', Icon: PackageIcon },
  { href: '/account/profile', label: 'My profile', hint: 'Name, mobile number', Icon: UserIcon },
  { href: '/account/addresses', label: 'Saved addresses', hint: 'Home, work and more', Icon: PinIcon },
  { href: '/account/payments', label: 'Payment methods', hint: 'UPI IDs and cards', Icon: CardIcon },
  { href: '/account/settings', label: 'Settings', hint: 'Password and security', Icon: GearIcon },
];

export const initials = (name = '') => name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('') || '?';
