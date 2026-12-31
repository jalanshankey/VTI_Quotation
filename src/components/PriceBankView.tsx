import { useMemo, useState } from 'react';
import { PriceBankEntry, ValveFamily } from '../types/vti';
import { FAMILY_META, FAMILY_ORDER } from '../data/vtiDefaults';
import { formatCurrency } from '../utils/quoteHelpers';

interface PriceBankViewProps {
  entries: PriceBankEntry[];
}

export function PriceBankView({ entries }: PriceBankViewProps) {
  const [search, setSearch] = useState('');
  const [familyFilter, setFamilyFilter] = useState<ValveFamily | 'ALL'>('ALL');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((e) => {
      if (familyFilter !== 'ALL' && e.family !== familyFilter) return false;
      if (!q) return true;
      return (
        e.tagNo.toLowerCase().includes(q) ||
        e.size.toLowerCase().includes(q) ||
        e.bodyCover.toLowerCase().includes(q) ||
        e.valveType.toLowerCase().includes(q) ||
        e.customerCompany.toLowerCase().includes(q) ||
        e.sourceRef.toLowerCase().includes(q)
      );
    });
  }, [entries, search, familyFilter]);

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200 pb-4">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Historical Price Bank
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Every unit rate you price in a quotation automatically indexes here to power one-click rate suggestions on future RFQs.
        </p>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 border-b border-slate-200 bg-slate-50/70">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
            <button
              type="button"
              onClick={() => setFamilyFilter('ALL')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                familyFilter === 'ALL' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              All ({entries.length})
            </button>
            {FAMILY_ORDER.map((f) => {
              const count = entries.filter((e) => e.family === f).length;
              if (count === 0) return null;
              return (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFamilyFilter(f)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                    familyFilter === f ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  {FAMILY_META[f].shortLabel} ({count})
                </button>
              );
            })}
          </div>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search size, MOC, tag, customer..."
            className="h-9 w-64 px-3 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
          />
        </div>

        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No matching historical prices found. Enter commercial rates in any quotation to populate your Price Bank.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-medium">
                  <th className="py-2.5 px-3 text-left">Family</th>
                  <th className="py-2.5 px-3 text-left">Tag</th>
                  <th className="py-2.5 px-3 text-left">Size / Class</th>
                  <th className="py-2.5 px-3 text-left">Body / MOC</th>
                  <th className="py-2.5 px-3 text-left">Operation</th>
                  <th className="py-2.5 px-3 text-left">Offer Ref &amp; Customer</th>
                  <th className="py-2.5 px-3 text-right">Unit Price</th>
                  <th className="py-2.5 px-3 text-right">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((entry) => (
                  <tr key={entry.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-3 font-medium text-slate-900 whitespace-nowrap">
                      {FAMILY_META[entry.family].shortLabel}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-700 whitespace-nowrap">
                      {entry.tagNo || '-'}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-900 whitespace-nowrap">
                      {entry.size} · {entry.ratingClass}
                    </td>
                    <td className="py-2.5 px-3 text-slate-700">{entry.bodyCover}</td>
                    <td className="py-2.5 px-3 text-slate-600 max-w-xs truncate">
                      {entry.operation}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-mono text-slate-800">{entry.sourceRef}</div>
                      <div className="text-[11px] text-slate-500">{entry.customerCompany}</div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                      {formatCurrency(entry.unitPrice, entry.currency)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {entry.quotedDate}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
