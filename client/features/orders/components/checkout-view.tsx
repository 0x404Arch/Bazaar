"use client";

import {
  ArrowLeft,
  CircleAlert,
  ShieldCheck,
  ShoppingCart,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { ApiError } from "@/shared/lib/api";
import { useMe } from "@/features/auth/hooks";
import { useCartItems, useCartStore, useCartSubtotal } from "@/features/cart/store";
import { formatPrice } from "@/shared/lib/format";
import { deliveryFeeFor } from "@/features/orders/utils";
import { useDeliverySettings, usePlaceOrder } from "@/features/orders/hooks";
import { useHydrated } from "@/shared/hooks/use-hydrated";

type ShippingFields = {
  shipping_name: string;
  shipping_phone: string;
  shipping_address: string;
};

type FieldErrors = Partial<Record<keyof ShippingFields, string>>;

const emptyFields: ShippingFields = {
  shipping_name: "",
  shipping_phone: "",
  shipping_address: "",
};

const MAX_ADDRESS_LENGTH = 500;

const textareaClass =
  "flex min-h-24 w-full rounded-lg border border-input bg-transparent px-2.5 py-2 text-base outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm dark:bg-input/30 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40";

function validateFields(values: ShippingFields): FieldErrors {
  const errors: FieldErrors = {};
  if (!values.shipping_name.trim()) {
    errors.shipping_name = "Enter your full name.";
  }
  const phone = values.shipping_phone.replace(/[\s-]+/g, "");
  if (!phone) {
    errors.shipping_phone = "Enter your phone number.";
  } else if (!/^\+?\d{10,15}$/.test(phone)) {
    errors.shipping_phone = "Enter a valid phone number.";
  }
  const address = values.shipping_address.trim();
  if (!address) {
    errors.shipping_address = "Enter your delivery address.";
  } else if (address.length > MAX_ADDRESS_LENGTH) {
    errors.shipping_address = "Address must be 500 characters or fewer.";
  }
  return errors;
}

type Failure = {
  message: string;
  conflict: boolean;
};

const noFailure: Failure = { message: "", conflict: false };

function describeFailure(error: unknown): {
  fields: FieldErrors;
  failure: Failure;
} {
  if (!(error instanceof ApiError)) {
    return {
      fields: {},
      failure: {
        message:
          "Could not place your order. Check your connection and try again.",
        conflict: false,
      },
    };
  }
  if (error.status === 409) {
    return {
      fields: {},
      failure: { message: error.message, conflict: true },
    };
  }
  if (error.status === 400 && error.data && typeof error.data === "object") {
    const fields: FieldErrors = {};
    const other: string[] = [];
    for (const [key, value] of Object.entries(
      error.data as Record<string, unknown>,
    )) {
      const text = Array.isArray(value)
        ? value.map((entry) => String(entry)).join(" ")
        : typeof value === "string"
          ? value
          : "";
      if (!text) continue;
      if (
        key === "shipping_name" ||
        key === "shipping_phone" ||
        key === "shipping_address"
      ) {
        fields[key] = text;
      } else {
        other.push(text);
      }
    }
    return {
      fields,
      failure: {
        message:
          other.join(" ") ||
          (Object.keys(fields).length > 0
            ? ""
            : "Could not place your order. Check your details and try again."),
        conflict: false,
      },
    };
  }
  return {
    fields: {},
    failure: {
      message:
        error.status >= 500
          ? "Could not place your order. Please try again."
          : error.message,
      conflict: false,
    },
  };
}

function applyConflictToCart(error: ApiError) {
  const data: unknown = error.data;
  if (!data || typeof data !== "object") return;
  const { product_id: productId, available } = data as Record<string, unknown>;
  if (typeof productId !== "number" || typeof available !== "number") return;

  const cart = useCartStore.getState();
  if (available >= 1) {
    cart.setStock(productId, available);
    cart.setQuantity(productId, available);
  } else if (available === 0) {
    cart.removeItem(productId);
  }
}

function FailureAlert({ failure }: { failure: Failure }) {
  if (!failure.message) return null;
  return (
    <div
      role="alert"
      className="flex flex-col gap-1.5 rounded-xl bg-destructive/10 p-3 text-sm text-destructive ring-1 ring-destructive/20"
    >
      <p className="flex items-start gap-2">
        <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <span>{failure.message}</span>
      </p>
      {failure.conflict ? (
        <Link
          href="/cart"
          className="font-semibold underline underline-offset-4"
        >
          Review your cart
        </Link>
      ) : null}
    </div>
  );
}

function CheckoutSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true">
      <h1 className="sr-only">Loading checkout</h1>
      <div className="h-8 w-40 animate-pulse rounded bg-muted" />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex flex-col gap-6">
          <div className="h-64 animate-pulse rounded-2xl bg-muted" />
          <div className="h-32 animate-pulse rounded-2xl bg-muted" />
        </div>
        <div className="h-72 animate-pulse rounded-2xl bg-muted" />
      </div>
      <span role="status" className="sr-only">
        Loading checkout…
      </span>
    </div>
  );
}

export function CheckoutView() {
  const router = useRouter();
  const hydrated = useHydrated();
  const me = useMe();
  const items = useCartItems();
  const subtotal = useCartSubtotal();
  const clearCart = useCartStore((state) => state.clear);
  const placeOrder = usePlaceOrder();
  const settings = useDeliverySettings({
    enabled: hydrated && items.length > 0,
  });

  const [values, setValues] = useState<ShippingFields>(emptyFields);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [failure, setFailure] = useState<Failure>(noFailure);
  // Blocks a second submit fired before the mutation's pending state renders.
  const submitting = useRef(false);

  // UX only; Django still rejects unauthenticated requests.
  const checkedInitialSession = useRef(false);
  useEffect(() => {
    if (me.isPending || checkedInitialSession.current) return;
    checkedInitialSession.current = true;
    if (me.data === null) {
      router.replace("/login");
    }
  }, [me.isPending, me.data, router]);

  const updateField = (field: keyof ShippingFields, value: string) => {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting.current || placeOrder.isPending) return;

    const fieldErrors = validateFields(values);
    setErrors(fieldErrors);
    const firstInvalid = Object.keys(fieldErrors)[0];
    if (firstInvalid) {
      document.getElementById(`checkout-${firstInvalid}`)?.focus();
      return;
    }

    setFailure(noFailure);
    submitting.current = true;
    placeOrder.mutate(
      {
        items: items.map((item) => ({
          product_id: item.productId,
          quantity: item.quantity,
        })),
        shipping_name: values.shipping_name.trim(),
        shipping_phone: values.shipping_phone.trim(),
        shipping_address: values.shipping_address.trim(),
      },
      {
        onSuccess: (order) => {
          clearCart();
          router.replace(`/orders/${order.id}?placed=1`);
        },
        onError: (error) => {
          submitting.current = false;
          if (error instanceof ApiError && error.status === 401) {
            router.replace("/login");
            return;
          }
          if (error instanceof ApiError && error.status === 409) {
            applyConflictToCart(error);
          }
          const described = describeFailure(error);
          setErrors(described.fields);
          setFailure(described.failure);
        },
      },
    );
  };

  if (me.isPending) {
    return <CheckoutSkeleton />;
  }

  if (me.isError) {
    return (
      <div className="rounded-3xl bg-card p-8 text-center ring-1 ring-foreground/10">
        <h1 className="text-xl font-semibold">Could not load your account</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Check your connection and try again.
        </p>
        <Button variant="outline" className="mt-4" onClick={() => me.refetch()}>
          Try again
        </Button>
      </div>
    );
  }

  if (!me.data) {
    return null;
  }

  if (!hydrated) {
    return <CheckoutSkeleton />;
  }

  if (items.length === 0) {
    return (
      <div className="flex flex-col gap-6">
        <FailureAlert failure={failure} />
        <div className="flex flex-col items-center gap-3 rounded-3xl bg-card px-4 py-14 text-center ring-1 ring-foreground/10">
          <span className="flex size-14 items-center justify-center rounded-full bg-primary/10 text-primary">
            <ShoppingCart className="size-7" aria-hidden="true" />
          </span>
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
            Your cart is empty
          </h1>
          <p className="max-w-sm text-sm text-muted-foreground">
            Add a few products before checking out.
          </p>
          <Button asChild className="mt-2 rounded-full px-5">
            <Link href="/products">Browse products</Link>
          </Button>
        </div>
      </div>
    );
  }

  if (settings.isError) {
    return (
      <div className="rounded-3xl bg-card p-8 text-center ring-1 ring-foreground/10">
        <h1 className="text-xl font-semibold">
          Could not load delivery settings
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Check your connection and try again.
        </p>
        <Button
          variant="outline"
          className="mt-4"
          onClick={() => settings.refetch()}
        >
          Try again
        </Button>
      </div>
    );
  }

  if (!settings.data) {
    return <CheckoutSkeleton />;
  }

  const deliveryFee = deliveryFeeFor(subtotal, settings.data);
  const total = subtotal + deliveryFee;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
          Checkout
        </h1>
        <Link
          href="/cart"
          className="flex items-center gap-1 text-sm font-semibold text-primary hover:underline"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Back to cart
        </Link>
      </div>

      <form
        noValidate
        onSubmit={handleSubmit}
        className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]"
      >
        <div className="flex min-w-0 flex-col gap-6">
          <section
            aria-labelledby="shipping-heading"
            className="rounded-2xl bg-card p-5 ring-1 ring-foreground/10 sm:p-6"
          >
            <h2 id="shipping-heading" className="text-lg font-bold">
              Shipping details
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              We’ll deliver to this address and collect cash on delivery.
            </p>

            <div className="mt-4 flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="checkout-shipping_name">Full name</Label>
                <Input
                  id="checkout-shipping_name"
                  name="shipping_name"
                  autoComplete="name"
                  className="h-10 rounded-lg"
                  value={values.shipping_name}
                  aria-invalid={Boolean(errors.shipping_name)}
                  aria-describedby={
                    errors.shipping_name
                      ? "checkout-shipping_name-error"
                      : undefined
                  }
                  onChange={(event) =>
                    updateField("shipping_name", event.target.value)
                  }
                />
                {errors.shipping_name ? (
                  <p
                    id="checkout-shipping_name-error"
                    className="text-sm text-destructive"
                  >
                    {errors.shipping_name}
                  </p>
                ) : null}
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="checkout-shipping_phone">Phone</Label>
                <Input
                  id="checkout-shipping_phone"
                  name="shipping_phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  className="h-10 rounded-lg"
                  value={values.shipping_phone}
                  aria-invalid={Boolean(errors.shipping_phone)}
                  aria-describedby={
                    errors.shipping_phone
                      ? "checkout-shipping_phone-error"
                      : undefined
                  }
                  onChange={(event) =>
                    updateField("shipping_phone", event.target.value)
                  }
                />
                {errors.shipping_phone ? (
                  <p
                    id="checkout-shipping_phone-error"
                    className="text-sm text-destructive"
                  >
                    {errors.shipping_phone}
                  </p>
                ) : null}
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="checkout-shipping_address">
                  Delivery address
                </Label>
                <textarea
                  id="checkout-shipping_address"
                  name="shipping_address"
                  autoComplete="street-address"
                  rows={3}
                  maxLength={MAX_ADDRESS_LENGTH}
                  className={textareaClass}
                  value={values.shipping_address}
                  aria-invalid={Boolean(errors.shipping_address)}
                  aria-describedby={
                    errors.shipping_address
                      ? "checkout-shipping_address-error"
                      : undefined
                  }
                  onChange={(event) =>
                    updateField("shipping_address", event.target.value)
                  }
                />
                {errors.shipping_address ? (
                  <p
                    id="checkout-shipping_address-error"
                    className="text-sm text-destructive"
                  >
                    {errors.shipping_address}
                  </p>
                ) : null}
              </div>
            </div>
          </section>

          <section
            aria-labelledby="payment-heading"
            className="rounded-2xl bg-card p-5 ring-1 ring-foreground/10 sm:p-6"
          >
            <h2 id="payment-heading" className="text-lg font-bold">
              Payment
            </h2>
            <label className="mt-4 flex cursor-default items-start gap-3 rounded-xl border border-primary/30 bg-primary/5 p-4">
              <input
                type="radio"
                name="payment"
                value="cod"
                checked
                readOnly
                className="mt-0.5 size-4 accent-primary"
              />
              <span>
                <span className="block text-sm font-semibold">
                  Cash on Delivery
                </span>
                <span className="mt-0.5 block text-sm text-muted-foreground">
                  Pay in cash when your order arrives. No online payment is
                  taken now.
                </span>
              </span>
            </label>
          </section>
        </div>

        <aside
          aria-labelledby="checkout-summary-heading"
          className="min-w-0 lg:sticky lg:top-24 lg:self-start"
        >
          <div className="flex flex-col gap-4 rounded-2xl bg-card p-5 ring-1 ring-foreground/10">
            <h2 id="checkout-summary-heading" className="text-lg font-bold">
              Order Summary
            </h2>

            <ul className="flex flex-col gap-2 text-sm">
              {items.map((item) => (
                <li
                  key={item.productId}
                  className="flex items-start justify-between gap-3"
                >
                  <span className="min-w-0 break-words">
                    <span className="font-medium">{item.name}</span>
                    <span className="block text-xs text-muted-foreground">
                      Qty {item.quantity} × {formatPrice(item.price)}
                    </span>
                  </span>
                  <span className="font-semibold">
                    {formatPrice(
                      (Number(item.price) * item.quantity).toFixed(2),
                    )}
                  </span>
                </li>
              ))}
            </ul>

            <dl className="flex flex-col gap-3 border-t pt-4 text-sm">
              <div className="flex items-center justify-between gap-4">
                <dt className="text-muted-foreground">Subtotal</dt>
                <dd className="font-semibold">
                  {formatPrice(subtotal.toFixed(2))}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="text-muted-foreground">Delivery Fee</dt>
                <dd
                  className={
                    deliveryFee === 0
                      ? "font-semibold text-primary"
                      : "font-semibold"
                  }
                >
                  {deliveryFee === 0
                    ? "Free"
                    : formatPrice(deliveryFee.toFixed(2))}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 border-t pt-3">
                <dt className="text-base font-bold">Total</dt>
                <dd className="text-xl font-bold">
                  {formatPrice(total.toFixed(2))}
                </dd>
              </div>
            </dl>

            <FailureAlert failure={failure} />

            <Button
              type="submit"
              className="h-11 w-full rounded-xl text-base font-semibold shadow-md shadow-primary/25"
              disabled={placeOrder.isPending}
            >
              {placeOrder.isPending ? "Placing Order…" : "Place Order"}
            </Button>

            <p className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
              <ShieldCheck className="size-4" aria-hidden="true" />
              Secure Checkout · Cash on Delivery
            </p>
          </div>
        </aside>
      </form>
    </div>
  );
}
