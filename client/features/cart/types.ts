/** Snapshot of a product kept in the browser cart. The server reprices at checkout. */
export type CartItem = {
  productId: number;
  name: string;
  price: string;
  imageUrl: string | null;
  sellerUsername: string;
  stock: number;
  quantity: number;
};
