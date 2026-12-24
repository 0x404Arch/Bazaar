export default function Loading() {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-8 outline-none sm:px-6"
      aria-busy="true"
    >
      <div className="h-8 w-48 animate-pulse rounded-lg bg-muted" />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-4">
        {Array.from({ length: 6 }, (_, index) => (
          <div
            key={index}
            className="aspect-3/4 animate-pulse rounded-2xl bg-muted"
          />
        ))}
      </div>
      <span role="status" className="sr-only">
        Loading…
      </span>
    </main>
  );
}
