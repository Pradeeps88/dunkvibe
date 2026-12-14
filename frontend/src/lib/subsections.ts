// Sub-sections shown under T-Shirts, Jeans and Jackets. None has products yet, so every one is
// shown as "Coming soon". To launch one, give it products and link it from here.
export const SUBSECTIONS: Record<string, string[]> = {
  't-shirts': ['Oversized', 'Regular fit', 'Graphic', 'Polo', 'Henley', 'Full sleeve', 'Acid wash'],
  jeans: ['Slim fit', 'Straight fit', 'Relaxed fit', 'Baggy', 'Bootcut', 'Cargo denim'],
  jackets: ['Bomber', 'Denim', 'Leather', 'Puffer', 'Varsity', 'Windcheater', 'Overshirt'],
};
export const slugFromHref = (href: string) => new URL(href, 'http://x').searchParams.get('category') ?? '';
