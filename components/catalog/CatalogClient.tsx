'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { ArrowRight, Search } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { CATEGORIES, type CatalogPartHit } from '@/lib/contracts';

export function CatalogClient({ parts }: { parts: CatalogPartHit[] }) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string>('all');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return parts.filter((p) => {
      if (category !== 'all' && p.category !== category) return false;
      if (!q) return true;
      return `${p.partNumber} ${p.manufacturer} ${p.description} ${p.category}`
        .toLowerCase()
        .includes(q);
    });
  }, [parts, query, category]);

  return (
    <div className="animate-panel space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            Spare part catalog
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Browse verified industrial SKUs or start an urgent request directly.
          </p>
        </div>
        <Button nativeButton={false} render={<Link href="/new" />}>
          <span>Custom part request</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>

      <Card className="py-0">
        <CardContent className="p-4 space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative min-w-[220px] flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search part number, brand, or description"
                aria-label="Search spare parts"
                className="pl-9"
              />
            </div>

            <div className="inline-flex flex-wrap rounded-lg border border-hairline bg-panel p-0.5">
              <button
                type="button"
                onClick={() => setCategory('all')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  category === 'all'
                    ? 'bg-raised text-ink shadow-xs'
                    : 'text-muted-foreground hover:text-ink'
                }`}
              >
                All ({parts.length})
              </button>
              {CATEGORIES.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCategory(c)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    category === c
                      ? 'bg-raised text-ink shadow-xs'
                      : 'text-muted-foreground hover:text-ink'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>

          {filtered.length === 0 ? (
            <div className="py-12 text-center text-sm text-muted-foreground">
              <p className="font-semibold text-ink">
                No catalog parts match your search.
              </p>
              <Link
                href="/new"
                className="mt-2 inline-block text-xs font-semibold text-link hover:underline"
              >
                Describe your part in the request form instead
              </Link>
            </div>
          ) : (
            <Table>
              <caption className="visually-hidden">
                Industrial spare parts catalog
              </caption>
              <TableHeader>
                <TableRow>
                  <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Part number
                  </TableHead>
                  <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Brand
                  </TableHead>
                  <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Description
                  </TableHead>
                  <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Category
                  </TableHead>
                  <TableHead className="text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Action
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((part) => {
                  const qs = new URLSearchParams({
                    part: part.partNumber,
                    brand: part.manufacturer,
                    desc: part.description,
                    cat: part.category,
                  }).toString();

                  return (
                    <TableRow key={part.id} className="hover:bg-hover">
                      <TableCell className="font-mono text-xs font-bold text-ink">
                        {part.partNumber}
                      </TableCell>
                      <TableCell className="text-xs font-semibold text-ink">
                        {part.manufacturer}
                      </TableCell>
                      <TableCell className="text-sm text-ink">
                        {part.description}
                      </TableCell>
                      <TableCell>
                        <Badge variant="secondary">{part.category}</Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          size="sm"
                          variant="outline"
                          nativeButton={false}
                          render={<Link href={`/new?${qs}`} />}
                        >
                          <span>Request</span>
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
