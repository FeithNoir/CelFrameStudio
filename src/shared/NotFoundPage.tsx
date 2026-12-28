export function NotFoundPage() {
  return (
    <main
      className="min-h-dvh w-full flex items-center justify-center px-4 py-8"
      style={{
        backgroundColor: 'var(--bg-canvas)',
        color: 'var(--text-primary)',
      }}
    >
      <section
        className="w-full max-w-lg flex flex-col gap-4 p-6 rounded-lg border"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-hairline)',
        }}
      >
        <p
          className="font-mono-tabular text-xs"
          style={{color: 'var(--accent-primary)'}}
        >
          404
        </p>
        <h1 className="font-display text-2xl font-semibold">Page not found</h1>
        <p className="text-sm leading-6" style={{color: 'var(--text-secondary)'}}>
          This address is not part of the CelFrame Studio demo. Open the workstation to load the
          starter scene, or go back to the previous page.
        </p>
        <div className="flex flex-wrap gap-3">
          <a
            href="/"
            className="inline-flex items-center justify-center min-h-11 px-4 rounded-md text-xs font-semibold text-white"
            style={{backgroundColor: 'var(--accent-primary)'}}
          >
            Open CelFrame Studio
          </a>
          <button
            type="button"
            onClick={() => window.history.back()}
            className="inline-flex items-center justify-center min-h-11 px-4 rounded-md border text-xs font-medium cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderColor: 'var(--border-strong)',
              color: 'var(--text-primary)',
            }}
          >
            Go back
          </button>
        </div>
      </section>
    </main>
  );
}
