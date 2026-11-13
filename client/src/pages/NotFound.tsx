import { Link } from "react-router-dom";

export default function NotFound() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-linear-to-b from-secondary to-background px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 text-center shadow-sm sm:p-8">
        <p className="text-sm font-semibold uppercase tracking-widest text-primary">Error 404</p>
        <h1 className="mt-2 text-4xl font-semibold text-primary">Page not found</h1>
        <p className="mt-3 text-muted-foreground">The page you are looking for does not exist or may have moved.</p>
        <Link
          to="/"
          className="mt-6 inline-block rounded-xl bg-primary px-5 py-2.5 font-medium text-primary-foreground transition hover:opacity-90"
        >
          Go to my events
        </Link>
      </div>
    </main>
  );
}