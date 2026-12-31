import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Cpu, Download, RotateCcw, Upload } from 'lucide-react';
import {
  LlmProviderId,
  LlmProviderStatus,
  QuotationRecord,
  WorkspaceSettings,
} from '../types/vti';
import { FALLBACK_PROVIDERS, fetchLlmProviders } from '../utils/llmProviders';

interface CompanySettingsViewProps {
  settings: WorkspaceSettings;
  quotations: QuotationRecord[];
  onSaveSettings: (next: WorkspaceSettings) => void;
  onImportBackup: (data: { quotations: QuotationRecord[]; settings: WorkspaceSettings }) => void;
  onResetSamples: () => void;
}

export function CompanySettingsView({
  settings,
  quotations,
  onSaveSettings,
  onImportBackup,
  onResetSamples,
}: CompanySettingsViewProps) {
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [providers, setProviders] = useState<LlmProviderStatus[]>(FALLBACK_PROVIDERS);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    fetchLlmProviders().then((data) => {
      if (active) setProviders(data.providers);
    });
    return () => {
      active = false;
    };
  }, []);

  const selectedProviderId: LlmProviderId = settings.llmConfig?.provider || 'local';
  const activeProvider =
    providers.find((p) => p.id === selectedProviderId) || providers[0];
  const selectedModel = settings.llmConfig?.model || activeProvider.defaultModel;

  const notify = (msg: string) => {
    setSavedNotice(msg);
    window.setTimeout(() => setSavedNotice(null), 3000);
  };

  const handleExportBackup = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      settings,
      quotations,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vti-quotation-studio-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    notify('Workspace backup exported.');
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as {
        settings?: WorkspaceSettings;
        quotations?: QuotationRecord[];
      };
      if (!Array.isArray(parsed.quotations) || !parsed.settings) {
        notify('Invalid backup file format.');
        return;
      }
      onImportBackup({ quotations: parsed.quotations, settings: parsed.settings });
      notify(`Restored ${parsed.quotations.length} quotation(s).`);
    } catch {
      notify('Could not read JSON backup file.');
    }
    e.target.value = '';
  };

  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Company Profiles &amp; Defaults
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Manage VTI India (Taloja) and Dubai (Valves Olin Trading LLC) letterhead details, signatories, default terms, and local workspace backups.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportBackup}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export Backup
          </button>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            Restore JSON
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".json"
            onChange={handleRestoreFile}
            className="hidden"
          />
        </div>
      </div>

      {savedNotice && (
        <div className="px-4 py-2 rounded-lg border border-blue-200 bg-blue-50 text-blue-900 text-xs font-medium">
          {savedNotice}
        </div>
      )}

      {/* AI Model Providers */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 inline-flex items-center gap-2">
              <Cpu className="w-4 h-4 text-blue-700" />
              RFQ Parser &amp; AI Model Providers
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Use the <strong>Built-in Parser (No AI / Free)</strong> for Excel/CSV BOQs and email threads with zero API keys, or choose an external AI provider for scanned PDFs and photos.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <div>
            <label className="block text-slate-600 mb-1">Default Parser / Provider</label>
            <select
              value={selectedProviderId}
              onChange={(e) => {
                const nextId = e.target.value as LlmProviderId;
                const found = providers.find((p) => p.id === nextId);
                onSaveSettings({
                  ...settings,
                  llmConfig: {
                    provider: nextId,
                    model: found?.defaultModel || 'vti-rules-v1',
                  },
                });
                notify(`Default parser set to ${found?.label || nextId}.`);
              }}
              className="w-full h-9 px-2.5 border border-slate-300 rounded-lg bg-white text-slate-900"
            >
              {providers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label} {p.id === 'local' ? '· Free / Always Ready' : p.configured ? '· Ready on server' : '· Env var needed'}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-slate-600 mb-1">Default Engine / Model</label>
            {selectedProviderId === 'custom' ? (
              <input
                value={selectedModel}
                onChange={(e) =>
                  onSaveSettings({
                    ...settings,
                    llmConfig: {
                      provider: selectedProviderId,
                      model: e.target.value,
                    },
                  })
                }
                placeholder="e.g. gpt-4o-mini or llama-3.3-70b-versatile"
                className="w-full h-9 px-2.5 border border-slate-300 rounded-lg font-mono text-slate-900"
              />
            ) : (
              <select
                value={selectedModel}
                disabled={selectedProviderId === 'local'}
                onChange={(e) =>
                  onSaveSettings({
                    ...settings,
                    llmConfig: {
                      provider: selectedProviderId,
                      model: e.target.value,
                    },
                  })
                }
                className="w-full h-9 px-2.5 border border-slate-300 rounded-lg bg-white disabled:bg-slate-100 disabled:text-slate-500 font-mono text-slate-900"
              >
                {activeProvider.models.map((m) => (
                  <option key={m} value={m}>
                    {m === 'vti-rules-v1' ? 'On-Device Rule Engine (No API Key)' : m}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
          {providers.map((p) => (
            <div
              key={p.id}
              className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-slate-50/50 text-xs"
            >
              <div className="min-w-0">
                <div className="font-medium text-slate-900 flex items-center gap-1.5">
                  {p.configured && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
                  {p.label}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5 font-mono">
                  {p.id === 'local'
                    ? 'Works offline in browser · Excel/CSV BOQs, email text & rule checks'
                    : p.requiredEnvVars.join(' · ')}
                </div>
              </div>
              <span
                className={`text-[11px] font-medium whitespace-nowrap ${
                  p.configured ? 'text-emerald-700' : 'text-slate-500'
                }`}
              >
                {p.id === 'local' ? 'Always Ready (Free)' : p.configured ? 'Configured' : 'Set on server / Vercel'}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Entities */}
      <div className="space-y-4">
        <h2 className="text-sm font-semibold text-slate-900">Issuing Entities</h2>
        {settings.entities.map((ent, idx) => (
          <div key={ent.id} className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
            <div className="text-sm font-semibold text-slate-900">{ent.label}</div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-slate-600 mb-1">Company Name</label>
                <input
                  value={ent.companyName}
                  onChange={(e) => {
                    const entities = [...settings.entities];
                    entities[idx] = { ...ent, companyName: e.target.value };
                    onSaveSettings({ ...settings, entities });
                  }}
                  className="w-full h-9 px-2.5 border border-slate-300 rounded-lg text-slate-900"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">Phone</label>
                <input
                  value={ent.phone}
                  onChange={(e) => {
                    const entities = [...settings.entities];
                    entities[idx] = { ...ent, phone: e.target.value };
                    onSaveSettings({ ...settings, entities });
                  }}
                  className="w-full h-9 px-2.5 border border-slate-300 rounded-lg text-slate-900"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-slate-600 mb-1">Address</label>
                <input
                  value={ent.address}
                  onChange={(e) => {
                    const entities = [...settings.entities];
                    entities[idx] = { ...ent, address: e.target.value };
                    onSaveSettings({ ...settings, entities });
                  }}
                  className="w-full h-9 px-2.5 border border-slate-300 rounded-lg text-slate-900"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">Email</label>
                <input
                  value={ent.email}
                  onChange={(e) => {
                    const entities = [...settings.entities];
                    entities[idx] = { ...ent, email: e.target.value };
                    onSaveSettings({ ...settings, entities });
                  }}
                  className="w-full h-9 px-2.5 border border-slate-300 rounded-lg text-slate-900"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">Default Tax Line</label>
                <input
                  value={ent.defaultTaxLabel}
                  onChange={(e) => {
                    const entities = [...settings.entities];
                    entities[idx] = { ...ent, defaultTaxLabel: e.target.value };
                    onSaveSettings({ ...settings, entities });
                  }}
                  className="w-full h-9 px-2.5 border border-slate-300 rounded-lg text-slate-900"
                />
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Signatories */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
        <h2 className="text-sm font-semibold text-slate-900">Signatories</h2>
        <div className="space-y-3">
          {settings.signatories.map((sig, idx) => (
            <div key={sig.id} className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs">
              <input
                value={sig.name}
                onChange={(e) => {
                  const signatories = [...settings.signatories];
                  signatories[idx] = { ...sig, name: e.target.value };
                  onSaveSettings({ ...settings, signatories });
                }}
                className="h-9 px-2.5 border border-slate-300 rounded-lg text-slate-900"
              />
              <input
                value={sig.designation}
                onChange={(e) => {
                  const signatories = [...settings.signatories];
                  signatories[idx] = { ...sig, designation: e.target.value };
                  onSaveSettings({ ...settings, signatories });
                }}
                className="h-9 px-2.5 border border-slate-300 rounded-lg text-slate-700"
              />
              <input
                value={sig.email}
                onChange={(e) => {
                  const signatories = [...settings.signatories];
                  signatories[idx] = { ...sig, email: e.target.value };
                  onSaveSettings({ ...settings, signatories });
                }}
                className="h-9 px-2.5 border border-slate-300 rounded-lg text-slate-700"
              />
              <input
                value={sig.phone}
                onChange={(e) => {
                  const signatories = [...settings.signatories];
                  signatories[idx] = { ...sig, phone: e.target.value };
                  onSaveSettings({ ...settings, signatories });
                }}
                className="h-9 px-2.5 border border-slate-300 rounded-lg text-slate-700"
              />
            </div>
          ))}
        </div>
      </div>

      {/* Default 8 Standard Notes */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
        <h2 className="text-sm font-semibold text-slate-900">
          Default Standard Quotation Notes (8 items)
        </h2>
        <div className="space-y-2">
          {settings.defaultNotes.map((note, idx) => (
            <div key={idx} className="flex items-start gap-2 text-xs">
              <span className="font-mono text-slate-400 pt-2 w-5 shrink-0">{idx + 1}.</span>
              <textarea
                rows={2}
                value={note}
                onChange={(e) => {
                  const defaultNotes = [...settings.defaultNotes];
                  defaultNotes[idx] = e.target.value;
                  onSaveSettings({ ...settings, defaultNotes });
                }}
                className="flex-1 px-2.5 py-1.5 border border-slate-300 rounded-lg text-slate-800 resize-y"
              />
            </div>
          ))}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-sm font-semibold text-slate-900">Restore Sample Templates</div>
          <div className="text-xs text-slate-500 mt-0.5">
            Re-adds VTIQB2601389, Tata Steel Lot-4 (22 rows), and L&amp;T SAIL-ISP Rev 1 if deleted.
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            onResetSamples();
            notify('Sample templates restored.');
          }}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Restore Samples
        </button>
      </div>
    </div>
  );
}
