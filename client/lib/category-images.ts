/**
 * Category icons cropped from the Bazaar design mockups. Categories without an
 * image fall back to a lucide icon where one is defined.
 */
const categoryImages: Record<string, string> = {
  "fresh-produce": "/categories/fresh-produce.png",
  groceries: "/categories/groceries.png",
  fashion: "/categories/fashion.png",
  "home-living": "/categories/home-living.png",
  electronics: "/categories/electronics.png",
  "beauty-care": "/categories/beauty-care.png",
  sports: "/categories/sports.png",
};

export function categoryImage(slug: string): string | null {
  return categoryImages[slug] ?? null;
}
