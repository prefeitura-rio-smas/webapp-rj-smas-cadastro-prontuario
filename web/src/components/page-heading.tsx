export function PageHeading({ title, description }: { title: string; description?: string }) {
  return (
    <header className="space-y-2">
      <h1 className="text-2xl font-bold tracking-tight text-brand sm:text-3xl">{title}</h1>
      {description && <p className="max-w-prose text-sm leading-relaxed text-muted">{description}</p>}
    </header>
  );
}
