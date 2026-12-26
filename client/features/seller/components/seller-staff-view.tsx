"use client";

import { useState, type FormEvent } from "react";
import { SellerGate } from "@/features/auth/components/seller-gate";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { ApiError } from "@/shared/lib/api";
import {
  useAddVendorStaff,
  useRemoveVendorStaff,
  useUpdateVendorStaff,
  useVendorStaff,
} from "../hooks";
import type { StaffPermission, VendorStaff } from "../types";

const PERMISSION_OPTIONS: { value: StaffPermission; label: string }[] = [
  { value: "manage_products", label: "Manage products" },
  { value: "manage_orders", label: "Manage orders" },
];

const PERMISSION_LABELS: Record<StaffPermission, string> = {
  manage_products: "Manage products",
  manage_orders: "Manage orders",
};

type StaffFormErrors = {
  username?: string;
  permissions?: string;
  form?: string;
};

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

/** Maps a DRF error response onto staff form messages. */
function parseStaffError(error: unknown): StaffFormErrors {
  if (!(error instanceof ApiError)) {
    return { form: "Something went wrong. Please try again." };
  }

  const errors: StaffFormErrors = {};
  if (isRecord(error.data)) {
    const username = firstMessage(error.data.username);
    if (username) errors.username = username;
    const permissions = firstMessage(error.data.permissions);
    if (permissions) errors.permissions = permissions;
    const form =
      firstMessage(error.data.non_field_errors) ??
      firstMessage(error.data.detail);
    if (form) errors.form = form;
  }

  if (!errors.username && !errors.permissions && !errors.form) {
    errors.form = error.message;
  }
  return errors;
}

function staffErrorMessage(error: unknown): string {
  const parsed = parseStaffError(error);
  return (
    parsed.username ??
    parsed.permissions ??
    parsed.form ??
    "Something went wrong. Please try again."
  );
}

function togglePermission(
  current: StaffPermission[],
  permission: StaffPermission,
  checked: boolean,
): StaffPermission[] {
  if (checked) {
    return PERMISSION_OPTIONS.map((option) => option.value).filter(
      (value) => value === permission || current.includes(value),
    );
  }
  return current.filter((value) => value !== permission);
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

function AddStaffForm() {
  const add = useAddVendorStaff();
  const [username, setUsername] = useState("");
  const [permissions, setPermissions] = useState<StaffPermission[]>([]);
  const [errors, setErrors] = useState<StaffFormErrors>({});
  const pending = add.isPending;

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) {
      return;
    }

    const trimmed = username.trim();
    const nextErrors: StaffFormErrors = {};
    if (!trimmed) {
      nextErrors.username = "Username is required.";
    }
    if (permissions.length === 0) {
      nextErrors.permissions = "Choose at least one permission.";
    }
    if (nextErrors.username || nextErrors.permissions) {
      setErrors(nextErrors);
      return;
    }

    setErrors({});
    add.mutate(
      { username: trimmed, permissions },
      {
        onSuccess: () => {
          setUsername("");
          setPermissions([]);
          setErrors({});
        },
        onError: (error) => setErrors(parseStaffError(error)),
      },
    );
  };

  return (
    <Card className="rounded-2xl">
      <CardHeader>
        <CardTitle asChild>
          <h2>Add staff</h2>
        </CardTitle>
        <CardDescription>
          Let an existing account help manage your shop.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form
          onSubmit={handleSubmit}
          noValidate
          aria-busy={pending || undefined}
          className="flex flex-col gap-4"
        >
          <div className="flex flex-col gap-2">
            <Label htmlFor="staff-username">Username</Label>
            <Input
              id="staff-username"
              name="username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              disabled={pending}
              aria-invalid={errors.username ? true : undefined}
              aria-describedby={
                errors.username ? "staff-username-error" : undefined
              }
            />
            <FieldError id="staff-username-error" message={errors.username} />
          </div>

          <fieldset
            className="flex flex-col gap-2"
            aria-describedby={
              errors.permissions ? "staff-permissions-error" : undefined
            }
          >
            <legend className="text-sm font-medium">Permissions</legend>
            <div className="flex flex-wrap gap-4">
              {PERMISSION_OPTIONS.map((option) => (
                <label
                  key={option.value}
                  className="flex items-center gap-2 text-sm"
                >
                  <input
                    type="checkbox"
                    name={option.value}
                    checked={permissions.includes(option.value)}
                    onChange={(event) =>
                      setPermissions((current) =>
                        togglePermission(
                          current,
                          option.value,
                          event.target.checked,
                        ),
                      )
                    }
                    disabled={pending}
                    className="size-4 accent-primary"
                  />
                  {option.label}
                </label>
              ))}
            </div>
            <FieldError
              id="staff-permissions-error"
              message={errors.permissions}
            />
          </fieldset>

          {errors.form ? (
            <p
              role="alert"
              className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              {errors.form}
            </p>
          ) : null}

          <div>
            <Button type="submit" disabled={pending}>
              {pending ? "Adding…" : "Add staff"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function StaffRow({ member }: { member: VendorStaff }) {
  const update = useUpdateVendorStaff();
  const remove = useRemoveVendorStaff();
  const [editing, setEditing] = useState(false);
  const [permissions, setPermissions] = useState<StaffPermission[]>(
    member.permissions,
  );
  const [error, setError] = useState<string | null>(null);
  const pending = update.isPending || remove.isPending;

  const startEditing = () => {
    setPermissions(member.permissions);
    setError(null);
    setEditing(true);
  };

  const cancelEditing = () => {
    setPermissions(member.permissions);
    setError(null);
    setEditing(false);
  };

  const handleSave = () => {
    if (pending) {
      return;
    }
    if (permissions.length === 0) {
      setError("Choose at least one permission.");
      return;
    }
    setError(null);
    update.mutate(
      { id: member.id, permissions },
      {
        onSuccess: (updated) => {
          setPermissions(updated.permissions);
          setEditing(false);
        },
        onError: (updateError) => setError(staffErrorMessage(updateError)),
      },
    );
  };

  const handleRemove = () => {
    if (pending) {
      return;
    }
    setError(null);
    remove.mutate(member.id, {
      onError: (removeError) => setError(staffErrorMessage(removeError)),
    });
  };

  return (
    <li className="flex flex-col gap-3 rounded-2xl bg-card p-4 ring-1 ring-foreground/10 sm:flex-row sm:items-start sm:justify-between">
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <p className="break-words text-sm font-medium">{member.username}</p>
        {editing ? (
          <fieldset className="flex flex-col gap-2">
            <legend className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Permissions
            </legend>
            <div className="flex flex-wrap gap-4">
              {PERMISSION_OPTIONS.map((option) => (
                <label
                  key={option.value}
                  className="flex items-center gap-2 text-sm"
                >
                  <input
                    type="checkbox"
                    checked={permissions.includes(option.value)}
                    onChange={(event) =>
                      setPermissions((current) =>
                        togglePermission(
                          current,
                          option.value,
                          event.target.checked,
                        ),
                      )
                    }
                    disabled={pending}
                    className="size-4 accent-primary"
                  />
                  {option.label}
                </label>
              ))}
            </div>
          </fieldset>
        ) : (
          <div className="flex flex-wrap gap-2">
            {member.permissions.map((permission) => (
              <Badge key={permission} variant="secondary">
                {PERMISSION_LABELS[permission]}
              </Badge>
            ))}
          </div>
        )}
        {error ? (
          <p
            role="alert"
            className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive"
          >
            {error}
          </p>
        ) : null}
      </div>

      <div className="flex shrink-0 flex-wrap gap-2">
        {editing ? (
          <>
            <Button size="sm" disabled={pending} onClick={handleSave}>
              {update.isPending ? "Saving…" : "Save changes"}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={pending}
              onClick={cancelEditing}
            >
              Cancel
            </Button>
          </>
        ) : (
          <Button
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={startEditing}
          >
            Edit permissions
          </Button>
        )}
        <Button
          size="sm"
          variant="destructive"
          disabled={pending}
          onClick={handleRemove}
        >
          {remove.isPending ? "Removing…" : "Remove"}
        </Button>
      </div>
    </li>
  );
}

function StaffSkeleton() {
  return (
    <div className="flex flex-col gap-3" aria-busy="true">
      {Array.from({ length: 3 }, (_, index) => (
        <div
          key={index}
          className="h-20 animate-pulse rounded-2xl bg-muted"
        />
      ))}
      <span role="status" className="sr-only">
        Loading staff…
      </span>
    </div>
  );
}

function StaffManager() {
  const staff = useVendorStaff();

  if (staff.isPending) {
    return <StaffSkeleton />;
  }

  if (staff.isError) {
    return (
      <Card>
        <CardHeader>
          <CardTitle asChild>
            <h2>Could not load your staff</h2>
          </CardTitle>
          <CardDescription>
            Check your connection and try again.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="outline" onClick={() => staff.refetch()}>
            Try again
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-8">
      <AddStaffForm />
      <section aria-label="Your staff" className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Your staff</h2>
        {staff.data.length === 0 ? (
          <p className="rounded-2xl bg-card p-6 text-sm text-muted-foreground ring-1 ring-foreground/10">
            You haven&apos;t added any staff yet. Add an account by username
            above to let them help manage your shop.
          </p>
        ) : (
          <ul className="flex flex-col gap-3">
            {staff.data.map((member) => (
              <StaffRow key={member.id} member={member} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export function SellerStaffView() {
  return (
    <SellerGate>
      <StaffManager />
    </SellerGate>
  );
}
