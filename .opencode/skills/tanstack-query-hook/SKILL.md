---
name: tanstack-query-hook
description: Use when the Next.js client needs to fetch or change backend data with TanStack Query (API functions, query hooks, mutations, cache invalidation, loading and error states).
---

# TanStack Query hooks

Names, URLs and env variables below are placeholders. Match the real API contract and the existing structure of `client/`.

## Before coding

- Check the installed `@tanstack/react-query` version in `package.json`. The examples use the v5 object form: `useQuery({ queryKey, queryFn })`. In v5 the "no data yet" flag is `isPending`; older versions used `isLoading`.
- Look for existing API functions and hooks and follow their folder structure.
- Check that the backend endpoint exists. If it does not, report it instead of inventing it.

## Pattern

One plain API function per endpoint. It throws on a failed response.

```ts
export async function getProducts(): Promise<Product[]> {
  const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/products/`);
  if (!res.ok) throw new Error("Failed to load products");
  return res.json();
}
```

If the backend paginates, the response is an object with a `results` list. Type and unwrap it to match the API contract.

One small hook per use, in a file that starts with `"use client"`.

```ts
export function useProducts() {
  return useQuery({ queryKey: ["products"], queryFn: getProducts });
}

export function useAddProduct() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: addProduct,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["products"] }),
  });
}
```

## Rules

- Query keys are arrays from general to specific: `["products"]`, `["products", id]`. Keep them in one place so invalidation stays consistent.
- After a mutation, invalidate the affected keys. Do not copy server data into Zustand.
- `QueryClientProvider` must live in a Client Component. Use it once, high in the layout.
- If the page can fetch the data on the server and needs no client interactivity, use a Server Component instead of a hook.
- Every component using a query handles loading, error, empty and success states.
- Follow the auth approach in `AGENTS.md` for sending the token. If it is undecided, ask the caller.
- Type API data from the API contract. No `any`.
