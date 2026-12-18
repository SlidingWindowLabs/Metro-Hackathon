'use client';

import Link from 'next/link';
import { useState, useTransition } from 'react';
import { ArrowLeft, CheckCircle2, Loader2 } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { CATEGORIES } from '@/lib/contracts';
import { registerPublicSupplierAction } from '@/server/actions/suppliers';

export function SupplierRegisterForm() {
  const [name, setName] = useState('');
  const [type, setType] = useState<'dealer' | 'repair_shop' | 'factory'>(
    'dealer',
  );
  const [contactName, setContactName] = useState('');
  const [phone, setPhone] = useState('');
  const [area, setArea] = useState('Bhosari MIDC');
  const [address, setAddress] = useState('');
  const [selectedCategories, setSelectedCategories] = useState<string[]>([
    CATEGORIES[0],
  ]);
  const [brands, setBrands] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submittedName, setSubmittedName] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function toggleCategory(cat: string, checked: boolean) {
    setSelectedCategories((prev) =>
      checked ? [...prev, cat] : prev.filter((c) => c !== cat),
    );
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const fd = new FormData(e.currentTarget);

    startTransition(async () => {
      const res = await registerPublicSupplierAction({
        website: String(fd.get('website') ?? ''),
        name,
        type,
        contactName,
        phone,
        area,
        address: address || undefined,
        categories: selectedCategories as (typeof CATEGORIES)[number][],
        brands: brands
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      });

      if (!res.ok) {
        setError(res.message);
        return;
      }
      setSubmittedName(res.data.name);
    });
  }

  if (submittedName) {
    return (
      <Card className="animate-panel py-0">
        <CardContent className="p-6 text-center space-y-4">
          <CheckCircle2
            className="mx-auto h-10 w-10 text-success-text"
            aria-hidden="true"
          />
          <h1 className="font-display text-2xl font-bold text-ink">
            Registration received
          </h1>
          <p className="text-sm text-muted-foreground">
            {submittedName} is now in our supplier directory for operator
            verification. You will receive WhatsApp links when matching parts
            are requested nearby.
          </p>
          <Button
            variant="outline"
            nativeButton={false}
            render={<Link href="/" />}
          >
            Back to home
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="animate-panel space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="inline-flex min-h-9 items-center gap-1.5 text-sm font-semibold text-muted-foreground hover:text-ink"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Home</span>
          </Link>
          <span className="text-line">/</span>
          <h1 className="font-display text-xl font-bold tracking-tight text-ink sm:text-2xl">
            Supplier onboarding
          </h1>
        </div>
        <p className="text-xs text-muted-foreground">
          For Pune MIDC dealers and repair shops
        </p>
      </div>

      <Card className="py-0">
        <CardContent className="p-5 sm:p-6">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="visually-hidden" aria-hidden="true">
              <label htmlFor="sup-website">Website</label>
              <input
                id="sup-website"
                name="website"
                type="text"
                tabIndex={-1}
                autoComplete="off"
              />
            </div>

            {error ? (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="sup-name">Shop or company name *</Label>
                <Input
                  id="sup-name"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Shree Industrial Bearings"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="sup-type">Business type *</Label>
                <select
                  id="sup-type"
                  value={type}
                  onChange={(e) =>
                    setType(
                      e.target.value as 'dealer' | 'repair_shop' | 'factory',
                    )
                  }
                  className="h-10 w-full rounded-lg border border-line bg-raised px-3 text-sm text-ink shadow-xs"
                >
                  <option value="dealer">Authorized / Local Dealer</option>
                  <option value="repair_shop">Repair / Rewind Shop</option>
                  <option value="factory">Factory Surplus</option>
                </select>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="sup-contact">Contact person *</Label>
                <Input
                  id="sup-contact"
                  required
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  placeholder="e.g. Rajesh Patil"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="sup-phone">WhatsApp mobile *</Label>
                <Input
                  id="sup-phone"
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="10-digit mobile"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="sup-area">Industrial area *</Label>
                <Input
                  id="sup-area"
                  required
                  value={area}
                  onChange={(e) => setArea(e.target.value)}
                  placeholder="e.g. Bhosari MIDC, Chakan, Pimpri"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="sup-brands">Brands stocked (optional)</Label>
                <Input
                  id="sup-brands"
                  value={brands}
                  onChange={(e) => setBrands(e.target.value)}
                  placeholder="e.g. SKF, Festo, Schneider"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="sup-address">Shop address (optional)</Label>
              <Input
                id="sup-address"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Plot / Sector number for runner pickup"
              />
            </div>

            <fieldset className="space-y-2">
              <legend className="text-sm font-semibold text-ink">
                Part categories supplied *
              </legend>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {CATEGORIES.map((cat) => {
                  const checked = selectedCategories.includes(cat);
                  return (
                    <label
                      key={cat}
                      className={`flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border px-3 text-xs font-medium transition-colors ${
                        checked
                          ? 'border-brand bg-selected text-brand'
                          : 'border-hairline bg-panel text-ink hover:bg-hover'
                      }`}
                    >
                      <Checkbox
                        checked={checked}
                        onCheckedChange={(v) =>
                          toggleCategory(cat, Boolean(v))
                        }
                      />
                      <span>{cat}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>

            <Button
              type="submit"
              size="lg"
              disabled={isPending || selectedCategories.length === 0}
              className="w-full"
            >
              {isPending ? (
                <>
                  <Loader2
                    className="h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                  <span>Submitting...</span>
                </>
              ) : (
                <span>Register as supplier</span>
              )}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
