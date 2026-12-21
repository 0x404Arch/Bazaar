"use client";

import { ImageIcon, Pencil, Trash2 } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useState, type ChangeEvent, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError } from "@/lib/api";
import { useMe } from "@/lib/auth";
import {
  formatPrice,
  useCategories,
  useCreateProduct,
  useDeleteProduct,
  useMyProducts,
  useUpdateProduct,
  type Product,
  type ProductInput,
} from "@/lib/catalog";
import { cn } from "@/lib/utils";

type ProductField =
  | "name"
  | "description"
  | "price"
  | "stock"
  | "category"
  | "image";

type ProductFormErrors = {
  fields: Partial<Record<ProductField, string>>;
  form?: string;
};

type FormValues = {
  name: string;
  description: string;
  price: string;
  stock: string;
  category: string;
};

const textareaClass =
  "min-h-24 w-full rounded-lg border border-input bg-transparent px-2.5 py-2 text-base outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive md:text-sm dark:bg-input/30";

const selectClass =
  "h-9 w-full rounded-lg border border-input bg-transparent px-2.5 py-1 text-base outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive md:text-sm dark:bg-input/30";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function firstMessage(value: unknown): string | undefined {
  if (typeof value === "string") {
    return value;
  }
  if (Array.isArray(value) && typeof value[0] === "string") {
    return value[0];
  }
  return undefined;
}

/** Maps a DRF error response (field lists or detail) onto form messages. */
function parseProductError(error: unknown): ProductFormErrors {
  if (!(error instanceof ApiError)) {
    return { fields: {}, form: "Something went wrong. Please try again." };
  }

  const fields: ProductFormErrors["fields"] = {};
  let form: string | undefined;

  if (isRecord(error.data)) {
    for (const field of [
      "name",
      "description",
      "price",
      "stock",
      "category",
      "image",
    ] as const) {
      const message = firstMessage(error.data[field]);
      if (message) {
        fields[field] = message;
      }
    }
    form =
      firstMessage(error.data.non_field_errors) ??
      firstMessage(error.data.detail);
  }

  if (!form && Object.keys(fields).length === 0) {
    form = error.message;
  }

  return { fields, form };
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) {
    return null;
  }
  return (
    <p id={id} className="text-xs text-destructive">
      {message}
    </p>
  );
}

function ProductForm({
  product,
  onDone,
}: {
  product: Product | null;
  onDone: () => void;
}) {
  const categories = useCategories();
  const create = useCreateProduct();
  const update = useUpdateProduct();
  const [values, setValues] = useState<FormValues>({
    name: product?.name ?? "",
    description: product?.description ?? "",
    price: product?.price ?? "",
    stock: product ? String(product.stock) : "",
    category: product ? String(product.category) : "",
  });
  const [image, setImage] = useState<File | null>(null);
  const [removeImage, setRemoveImage] = useState(false);
  const [fileKey, setFileKey] = useState(0);
  const [errors, setErrors] = useState<ProductFormErrors>({ fields: {} });
  const pending = create.isPending || update.isPending;

  const updateField =
    (field: keyof FormValues) =>
    (
      event: ChangeEvent<
        HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
      >,
    ) => {
      const value = event.target.value;
      setValues((current) => ({ ...current, [field]: value }));
    };

  const reset = () => {
    setValues({
      name: "",
      description: "",
      price: "",
      stock: "",
      category: "",
    });
    setImage(null);
    setRemoveImage(false);
    setFileKey((key) => key + 1);
    setErrors({ fields: {} });
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) {
      return;
    }

    const fields: ProductFormErrors["fields"] = {};
    if (!values.name.trim()) {
      fields.name = "Name is required.";
    }
    const price = Number(values.price);
    if (!values.price.trim()) {
      fields.price = "Price is required.";
    } else if (!Number.isFinite(price) || price < 0) {
      fields.price = "Enter a valid price.";
    }
    const stock = Number(values.stock);
    if (!values.stock.trim()) {
      fields.stock = "Stock is required.";
    } else if (!Number.isInteger(stock) || stock < 0) {
      fields.stock = "Enter a whole number of items.";
    }
    if (!values.category) {
      fields.category = "Choose a category.";
    }
    if (Object.keys(fields).length > 0) {
      setErrors({ fields });
      return;
    }

    setErrors({ fields: {} });
    const input: ProductInput = {
      name: values.name.trim(),
      description: values.description.trim(),
      price: values.price.trim(),
      stock: values.stock.trim(),
      category: values.category,
      // A newly chosen file wins over the remove checkbox; undefined keeps the image.
      image: image ?? (removeImage ? null : undefined),
    };

    if (product) {
      update.mutate(
        { id: product.id, input },
        {
          onSuccess: () => onDone(),
          onError: (error) => setErrors(parseProductError(error)),
        },
      );
    } else {
      create.mutate(input, {
        onSuccess: () => {
          reset();
          onDone();
        },
        onError: (error) => setErrors(parseProductError(error)),
      });
    }
  };

  return (
    <Card className="rounded-2xl">
      <CardHeader>
        <CardTitle>{product ? "Edit product" : "Add a product"}</CardTitle>
        <CardDescription>
          {product
            ? `Editing ${product.name}`
            : "List a new item for buyers in your market."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form
          onSubmit={handleSubmit}
          noValidate
          className="flex flex-col gap-4"
        >
          <div className="flex flex-col gap-2">
            <Label htmlFor="product-name">Name</Label>
            <Input
              id="product-name"
              name="name"
              value={values.name}
              onChange={updateField("name")}
              disabled={pending}
              aria-invalid={errors.fields.name ? true : undefined}
              aria-describedby={
                errors.fields.name ? "product-name-error" : undefined
              }
            />
            <FieldError id="product-name-error" message={errors.fields.name} />
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="product-description">Description</Label>
            <textarea
              id="product-description"
              name="description"
              value={values.description}
              onChange={updateField("description")}
              disabled={pending}
              className={textareaClass}
              aria-invalid={errors.fields.description ? true : undefined}
              aria-describedby={
                errors.fields.description
                  ? "product-description-error"
                  : undefined
              }
            />
            <FieldError
              id="product-description-error"
              message={errors.fields.description}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-2">
              <Label htmlFor="product-price">Price (₹)</Label>
              <Input
                id="product-price"
                name="price"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                value={values.price}
                onChange={updateField("price")}
                disabled={pending}
                aria-invalid={errors.fields.price ? true : undefined}
                aria-describedby={
                  errors.fields.price ? "product-price-error" : undefined
                }
              />
              <FieldError
                id="product-price-error"
                message={errors.fields.price}
              />
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="product-stock">Stock</Label>
              <Input
                id="product-stock"
                name="stock"
                type="number"
                inputMode="numeric"
                min="0"
                step="1"
                value={values.stock}
                onChange={updateField("stock")}
                disabled={pending}
                aria-invalid={errors.fields.stock ? true : undefined}
                aria-describedby={
                  errors.fields.stock ? "product-stock-error" : undefined
                }
              />
              <FieldError
                id="product-stock-error"
                message={errors.fields.stock}
              />
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="product-category">Category</Label>
            <select
              id="product-category"
              name="category"
              value={values.category}
              onChange={updateField("category")}
              disabled={pending}
              className={selectClass}
              aria-invalid={errors.fields.category ? true : undefined}
              aria-describedby={
                errors.fields.category ? "product-category-error" : undefined
              }
            >
              <option value="">Choose a category</option>
              {categories.data?.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
            <FieldError
              id="product-category-error"
              message={errors.fields.category}
            />
            {categories.isError ? (
              <p className="text-xs text-destructive">
                Could not load categories.{" "}
                <button
                  type="button"
                  onClick={() => categories.refetch()}
                  className="underline underline-offset-2"
                >
                  Try again
                </button>
              </p>
            ) : null}
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="product-image">Image</Label>
            <Input
              key={fileKey}
              id="product-image"
              name="image"
              type="file"
              accept="image/*"
              onChange={(event) => {
                const file = event.target.files?.[0] ?? null;
                setImage(file);
                if (file) {
                  setRemoveImage(false);
                }
              }}
              disabled={pending}
              aria-invalid={errors.fields.image ? true : undefined}
              aria-describedby={
                errors.fields.image ? "product-image-error" : undefined
              }
            />
            <FieldError
              id="product-image-error"
              message={errors.fields.image}
            />
            {product?.image_url ? (
              <>
                <p className="text-xs text-muted-foreground">
                  Leave empty to keep the current image.
                </p>
                <label className="flex w-fit items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    name="remove_image"
                    checked={removeImage}
                    onChange={(event) => setRemoveImage(event.target.checked)}
                    disabled={pending}
                    className="size-4 accent-primary"
                  />
                  Remove current image
                </label>
              </>
            ) : null}
          </div>

          {errors.form ? (
            <p
              role="alert"
              className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              {errors.form}
            </p>
          ) : null}

          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={pending}>
              {pending
                ? "Saving…"
                : product
                  ? "Save changes"
                  : "Publish product"}
            </Button>
            {product ? (
              <Button
                type="button"
                variant="ghost"
                onClick={onDone}
                disabled={pending}
              >
                Cancel
              </Button>
            ) : null}
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function ProductThumbnail({ product }: { product: Product }) {
  return (
    <div className="relative size-14 shrink-0 overflow-hidden rounded-lg bg-muted">
      {product.image_url ? (
        <Image
          src={product.image_url}
          alt=""
          fill
          sizes="56px"
          className="object-cover"
        />
      ) : (
        <span className="flex h-full items-center justify-center text-muted-foreground">
          <ImageIcon className="size-5" aria-hidden="true" />
        </span>
      )}
    </div>
  );
}

function MyProductList({
  editingId,
  onEdit,
  onDeleted,
}: {
  editingId: number | null;
  onEdit: (product: Product) => void;
  onDeleted: (id: number) => void;
}) {
  const [page, setPage] = useState(1);
  const products = useMyProducts(page);
  const remove = useDeleteProduct();
  const [error, setError] = useState<string | null>(null);

  if (products.isPending) {
    return (
      <div className="flex flex-col gap-3" aria-busy="true">
        {Array.from({ length: 3 }, (_, index) => (
          <div
            key={index}
            className="h-20 animate-pulse rounded-2xl bg-muted"
          />
        ))}
        <span className="sr-only">Loading your products…</span>
      </div>
    );
  }

  if (products.isError) {
    if (products.error instanceof ApiError && products.error.status === 404) {
      return (
        <div className="rounded-2xl bg-card p-6 text-center ring-1 ring-foreground/10">
          <p className="font-medium">No products on this page</p>
          <p className="mt-1 text-sm text-muted-foreground">
            That page doesn’t exist.
          </p>
          {page > 1 ? (
            <Button
              variant="outline"
              className="mt-4"
              onClick={() => setPage(1)}
            >
              Back to page 1
            </Button>
          ) : null}
        </div>
      );
    }
    return (
      <div className="rounded-2xl bg-card p-6 text-center ring-1 ring-foreground/10">
        <p className="font-medium">Could not load your products</p>
        <Button
          variant="outline"
          className="mt-4"
          onClick={() => products.refetch()}
        >
          Try again
        </Button>
      </div>
    );
  }

  if (products.data.results.length === 0) {
    if (page > 1) {
      return (
        <div className="rounded-2xl bg-card p-6 text-center ring-1 ring-foreground/10">
          <p className="font-medium">No products on this page</p>
          <p className="mt-1 text-sm text-muted-foreground">
            There may have been changes to your listings.
          </p>
          <Button variant="outline" className="mt-4" onClick={() => setPage(1)}>
            Back to page 1
          </Button>
        </div>
      );
    }
    return (
      <p className="rounded-2xl bg-card p-6 text-sm text-muted-foreground ring-1 ring-foreground/10">
        You have not listed any products yet. Use the form to add your first
        one.
      </p>
    );
  }

  const handleDelete = (product: Product) => {
    if (!window.confirm(`Delete “${product.name}”? This cannot be undone.`)) {
      return;
    }
    setError(null);
    remove.mutate(product.id, {
      onSuccess: () => {
        onDeleted(product.id);
        if (page > 1 && products.data.results.length === 1) {
          setPage(page - 1);
        }
      },
      onError: (deleteError) =>
        setError(
          deleteError instanceof ApiError
            ? deleteError.message
            : "Could not delete this product.",
        ),
    });
  };

  return (
    <div className="flex flex-col gap-3">
      {error ? (
        <p
          role="alert"
          className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {error}
        </p>
      ) : null}

      <ul className="flex flex-col gap-3">
        {products.data.results.map((product) => (
          <li
            key={product.id}
            className={cn(
              "flex flex-wrap items-center gap-3 rounded-2xl bg-card p-3 ring-1 ring-foreground/10 transition-shadow hover:shadow-sm",
              editingId === product.id && "ring-2 ring-primary",
            )}
          >
            <ProductThumbnail product={product} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{product.name}</p>
              <p className="text-xs text-muted-foreground">
                {formatPrice(product.price)} · {product.stock} in stock ·{" "}
                {product.category_name}
              </p>
            </div>
            <div className="flex gap-1">
              <Button
                variant="outline"
                size="sm"
                onClick={() => onEdit(product)}
                aria-label={`Edit ${product.name}`}
              >
                <Pencil aria-hidden="true" />
              </Button>
              <Button
                variant="destructive"
                size="sm"
                disabled={remove.isPending}
                onClick={() => handleDelete(product)}
                aria-label={`Delete ${product.name}`}
              >
                <Trash2 aria-hidden="true" />
              </Button>
            </div>
          </li>
        ))}
      </ul>

      {products.data.previous || products.data.next || page > 1 ? (
        <nav
          aria-label="Pagination"
          className="flex items-center justify-center gap-3 pt-1"
        >
          <Button
            variant="outline"
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
          >
            Previous
          </Button>
          <span className="text-sm text-muted-foreground">Page {page}</span>
          <Button
            variant="outline"
            disabled={!products.data.next}
            onClick={() => setPage(page + 1)}
          >
            Next
          </Button>
        </nav>
      ) : null}
    </div>
  );
}

export function SellerProductsView() {
  const me = useMe();
  const [editing, setEditing] = useState<Product | null>(null);

  if (me.isPending) {
    return (
      <div className="flex flex-col gap-3" aria-busy="true">
        <div className="h-20 animate-pulse rounded-xl bg-muted" />
        <div className="h-20 animate-pulse rounded-xl bg-muted" />
        <span className="sr-only">Loading your seller account…</span>
      </div>
    );
  }

  if (me.isError) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Could not load your account</CardTitle>
          <CardDescription>
            Check your connection and try again.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="outline" onClick={() => me.refetch()}>
            Try again
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (!me.data) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Sign in to manage your products</CardTitle>
          <CardDescription>
            Seller tools are available to signed-in sellers.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button asChild>
            <Link href="/login">Sign in</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/register">Create an account</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (!me.data.is_seller) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Only sellers can list products</CardTitle>
          <CardDescription>
            Your account is set up as a buyer. An admin enables seller access
            for people who want to sell on Bazaar.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant="outline">
            <Link href="/become-seller">How to become a seller</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-8 lg:grid lg:grid-cols-[1.1fr_1fr] lg:items-start">
      <section aria-label="Your listings" className="flex min-w-0 flex-col gap-4">
        <MyProductList
          editingId={editing?.id ?? null}
          onEdit={setEditing}
          onDeleted={(id) =>
            setEditing((current) => (current?.id === id ? null : current))
          }
        />
      </section>

      <ProductForm
        key={editing?.id ?? "new"}
        product={editing}
        onDone={() => setEditing(null)}
      />
    </div>
  );
}
