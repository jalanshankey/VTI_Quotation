import { useState } from 'react';
import {
  AlertTriangle,
  CheckSquare,
  FileWarning,
  Loader2,
  Plus,
  Square,
  Trash2,
} from 'lucide-react';
import { DeviationRow, LlmPreference, QuotationRecord } from '../types/vti';
import { generateId } from '../utils/quoteHelpers';
import { draftDeviationsLocally } from '../utils/localRfqParser';

interface CompliancePanelProps {
  quote: QuotationRecord;
  llmConfig?: LlmPreference;
  onUpdate: (next: QuotationRecord) => void;
}

export function CompliancePanel({ quote, llmConfig, onUpdate }: CompliancePanelProps) {
  const [isDrafting, setIsDrafting] = useState(false);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [extraNotes, setExtraNotes] = useState('');

  const toggleMissingResolved = (id: string) => {
    onUpdate({
      ...quote,
      missingDocuments: quote.missingDocuments.map((m) =>
        m.id === id ? { ...m, resolved: !m.resolved } : m
      ),
      updatedAt: new Date().toISOString(),
    });
  };

  const toggleChecklist = (id: string) => {
    onUpdate({
      ...quote,
      submissionChecklist: quote.submissionChecklist.map((c) =>
        c.id === id ? { ...c, done: !c.done } : c
      ),
      updatedAt: new Date().toISOString(),
    });
  };

  const updateDeviation = (id: string, field: keyof DeviationRow, value: string) => {
    onUpdate({
      ...quote,
      deviations: quote.deviations.map((d) =>
        d.id === id ? { ...d, [field]: value } : d
      ),
      updatedAt: new Date().toISOString(),
    });
  };

  const addDeviationRow = () => {
    const newRow: DeviationRow = {
      id: generateId('dev'),
      annexureGroup:
        quote.workflowType === 'special_sluice_gates'
          ? 'Annexure-I (Technical Deviation)'
          : 'Annexure-1 (Deviation)',
      documentClause: '',
      pageNo: '-',
      originalText: '',
      proposedDeviation: '',
    };
    onUpdate({
      ...quote,
      deviations: [...quote.deviations, newRow],
      updatedAt: new Date().toISOString(),
    });
  };

  const deleteDeviation = (id: string) => {
    onUpdate({
      ...quote,
      deviations: quote.deviations.filter((d) => d.id !== id),
      updatedAt: new Date().toISOString(),
    });
  };

  const handleDraftDeviations = async () => {
    setIsDrafting(true);
    setDraftError(null);
    try {
      const notesInput =
        extraNotes.trim() ||
        quote.complianceRisks.map((r) => `${r.clause}: ${r.requirement}`).join('\n');

      if (!llmConfig || llmConfig.provider === 'local') {
        const localRows = draftDeviationsLocally(notesInput, quote.terms).map((d) => ({
          id: generateId('dev'),
          annexureGroup: d.annexureGroup,
          documentClause: d.documentClause,
          pageNo: d.pageNo || '-',
          originalText: d.originalText,
          proposedDeviation: d.proposedDeviation,
        }));
        onUpdate({
          ...quote,
          deviations: [...quote.deviations, ...localRows],
          updatedAt: new Date().toISOString(),
        });
        setExtraNotes('');
        return;
      }

      const resp = await fetch('/api/rfq/draft-deviations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerCompany: quote.customerCompany,
          projectName: quote.projectName,
          currentTerms: quote.terms,
          tenderNotes: notesInput,
          provider: llmConfig.provider,
          model: llmConfig.model,
        }),
      });
      const rawText = await resp.text();
      let payload: {
        deviations?: Array<{
          annexureGroup: string;
          documentClause: string;
          pageNo?: string;
          originalText: string;
          proposedDeviation: string;
        }>;
        error?: string;
      } = {};
      try {
        payload = rawText ? (JSON.parse(rawText) as typeof payload) : {};
      } catch {
        if (resp.status === 404) {
          throw new Error(
            'The deviation drafting endpoint (/api/rfq/draft-deviations) was not found on this deployment. Redeploy with the latest serverless API routes and configure a provider key (GEMINI_API_KEY, OPENAI_API_KEY, or ANTHROPIC_API_KEY).'
          );
        }
        throw new Error(
          `Server returned an unexpected response (HTTP ${resp.status}). ${rawText.slice(0, 120)}`
        );
      }
      if (!resp.ok || !payload.deviations) {
        throw new Error(payload.error || 'Could not draft deviation wording.');
      }
      const added: DeviationRow[] = payload.deviations.map((d) => ({
        id: generateId('dev'),
        annexureGroup: d.annexureGroup,
        documentClause: d.documentClause,
        pageNo: d.pageNo || '-',
        originalText: d.originalText,
        proposedDeviation: d.proposedDeviation,
      }));
      onUpdate({
        ...quote,
        deviations: [...quote.deviations, ...added],
        updatedAt: new Date().toISOString(),
      });
      setExtraNotes('');
    } catch (err: unknown) {
      setDraftError(err instanceof Error ? err.message : 'Unable to draft deviations.');
    } finally {
      setIsDrafting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Missing Documents & Discrepancies */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200 mb-3">
            <h3 className="text-sm font-semibold text-slate-900">
              Missing Referenced Documents
            </h3>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {quote.missingDocuments.filter((m) => !m.resolved).length} open
            </span>
          </div>

          {quote.missingDocuments.length === 0 ? (
            <p className="text-sm text-slate-500">
              No missing referenced attachments flagged for this enquiry.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {quote.missingDocuments.map((m) => (
                <li key={m.id} className="py-3 flex items-start gap-3">
                  <button
                    type="button"
                    onClick={() => toggleMissingResolved(m.id)}
                    className="mt-0.5 text-slate-500 hover:text-blue-700 cursor-pointer shrink-0"
                    aria-label={m.resolved ? 'Mark unresolved' : 'Mark received'}
                  >
                    {m.resolved ? (
                      <CheckSquare className="w-4 h-4 text-emerald-600" />
                    ) : (
                      <Square className="w-4 h-4" />
                    )}
                  </button>
                  <div className="min-w-0">
                    <div
                      className={`text-sm font-medium ${
                        m.resolved ? 'line-through text-slate-400' : 'text-slate-900'
                      }`}
                    >
                      {m.documentName}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {m.referencedIn ? `Ref: ${m.referencedIn} · ` : ''}
                      {m.impact}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200 mb-3">
            <h3 className="text-sm font-semibold text-slate-900">
              Document Discrepancies
            </h3>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {quote.documentDiscrepancies.length} noted
            </span>
          </div>

          {quote.documentDiscrepancies.length === 0 ? (
            <p className="text-sm text-slate-500">
              No internal document number or plant mismatches recorded.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {quote.documentDiscrepancies.map((d) => (
                <li key={d.id} className="py-3 space-y-1">
                  <div className="flex items-center gap-2 text-sm font-medium text-slate-900">
                    <FileWarning className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>{d.issue}</span>
                  </div>
                  <div className="text-xs text-slate-600 pl-6">
                    <div>A: {d.sourceA}</div>
                    <div>B: {d.sourceB}</div>
                    <div className="text-slate-800 font-medium mt-1">
                      Action: {d.recommendation}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Compliance Risks vs VTI Defaults */}
      <section className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200 mb-3">
          <h3 className="text-sm font-semibold text-slate-900">
            Tender Clauses vs. VTI Defaults
          </h3>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            {quote.complianceRisks.length} items
          </span>
        </div>

        {quote.complianceRisks.length === 0 ? (
          <p className="text-sm text-slate-500">
            No tender clause conflicts logged yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500 font-medium">
                  <th className="py-2 pr-3 text-left">Clause</th>
                  <th className="py-2 pr-3 text-left">Severity</th>
                  <th className="py-2 pr-3 text-left">Customer Requirement</th>
                  <th className="py-2 pr-3 text-left">VTI Default</th>
                  <th className="py-2 text-left">Recommended Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {quote.complianceRisks.map((r) => (
                  <tr key={r.id} className="align-top">
                    <td className="py-3 pr-3 font-medium text-slate-900 whitespace-nowrap">
                      {r.clause}
                    </td>
                    <td className="py-3 pr-3 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-medium ${
                          r.severity === 'high'
                            ? 'text-red-700'
                            : r.severity === 'medium'
                              ? 'text-amber-700'
                              : 'text-slate-600'
                        }`}
                      >
                        <AlertTriangle className="w-3.5 h-3.5" />
                        {r.severity === 'high'
                          ? 'High'
                          : r.severity === 'medium'
                            ? 'Medium'
                            : 'Low'}
                      </span>
                    </td>
                    <td className="py-3 pr-3 text-slate-700">{r.requirement}</td>
                    <td className="py-3 pr-3 text-slate-500">{r.vtiDefault}</td>
                    <td className="py-3 text-slate-800">{r.actionNeeded}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Editable Deviation Table */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Deviation &amp; Exclusion Schedule
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Editable annexure table exported directly into Excel and attached to your formal offer.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={addDeviationRow}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Row
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={extraNotes}
            onChange={(e) => setExtraNotes(e.target.value)}
            placeholder="Optional clause notes to draft formal deviation wording from..."
            className="flex-1 h-9 px-3 text-xs bg-slate-50 border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-blue-600"
          />
          <button
            type="button"
            onClick={handleDraftDeviations}
            disabled={isDrafting}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 h-9 text-xs font-medium text-white bg-blue-800 hover:bg-blue-900 disabled:bg-blue-400 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {isDrafting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Drafting...
              </>
            ) : (
              'Draft Additional Deviations'
            )}
          </button>
        </div>

        {draftError && (
          <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-2.5">
            {draftError}
          </div>
        )}

        {quote.deviations.length === 0 ? (
          <p className="text-sm text-slate-500 py-2">
            No deviations recorded yet. Add a row above or draft from tender clauses.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 font-medium">
                  <th className="py-2 pr-2 text-left w-44">Annexure</th>
                  <th className="py-2 pr-2 text-left w-36">Clause</th>
                  <th className="py-2 pr-2 text-left w-16">Page</th>
                  <th className="py-2 pr-2 text-left">Original Text</th>
                  <th className="py-2 pr-2 text-left">Proposed Deviation</th>
                  <th className="py-2 w-8" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {quote.deviations.map((d) => (
                  <tr key={d.id} className="align-top">
                    <td className="py-2 pr-2">
                      <input
                        value={d.annexureGroup}
                        onChange={(e) => updateDeviation(d.id, 'annexureGroup', e.target.value)}
                        className="w-full px-2 py-1.5 border border-slate-200 rounded bg-white text-slate-900 focus:border-blue-600 focus:outline-none"
                      />
                    </td>
                    <td className="py-2 pr-2">
                      <input
                        value={d.documentClause}
                        onChange={(e) => updateDeviation(d.id, 'documentClause', e.target.value)}
                        className="w-full px-2 py-1.5 border border-slate-200 rounded bg-white font-mono text-slate-900 focus:border-blue-600 focus:outline-none"
                      />
                    </td>
                    <td className="py-2 pr-2">
                      <input
                        value={d.pageNo}
                        onChange={(e) => updateDeviation(d.id, 'pageNo', e.target.value)}
                        className="w-full px-2 py-1.5 border border-slate-200 rounded bg-white font-mono text-slate-900 focus:border-blue-600 focus:outline-none"
                      />
                    </td>
                    <td className="py-2 pr-2">
                      <textarea
                        rows={2}
                        value={d.originalText}
                        onChange={(e) => updateDeviation(d.id, 'originalText', e.target.value)}
                        className="w-full px-2 py-1.5 border border-slate-200 rounded bg-white text-slate-800 focus:border-blue-600 focus:outline-none resize-y"
                      />
                    </td>
                    <td className="py-2 pr-2">
                      <textarea
                        rows={2}
                        value={d.proposedDeviation}
                        onChange={(e) => updateDeviation(d.id, 'proposedDeviation', e.target.value)}
                        className="w-full px-2 py-1.5 border border-slate-200 rounded bg-white text-slate-900 focus:border-blue-600 focus:outline-none resize-y"
                      />
                    </td>
                    <td className="py-2 text-right">
                      <button
                        type="button"
                        onClick={() => deleteDeviation(d.id)}
                        aria-label="Remove deviation"
                        className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Sign & Stamp Checklist */}
      <section className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200 mb-3">
          <h3 className="text-sm font-semibold text-slate-900">
            Submission &amp; Sign/Stamp Checklist
          </h3>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            {quote.submissionChecklist.filter((c) => c.done).length} /{' '}
            {quote.submissionChecklist.length} complete
          </span>
        </div>

        {quote.submissionChecklist.length === 0 ? (
          <p className="text-sm text-slate-500">
            No submission documents listed yet.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {quote.submissionChecklist.map((c) => (
              <li key={c.id} className="py-2.5 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => toggleChecklist(c.id)}
                  className="text-slate-500 hover:text-blue-700 cursor-pointer shrink-0"
                  aria-label={c.done ? 'Mark incomplete' : 'Mark complete'}
                >
                  {c.done ? (
                    <CheckSquare className="w-4 h-4 text-emerald-600" />
                  ) : (
                    <Square className="w-4 h-4" />
                  )}
                </button>
                <span
                  className={`text-sm flex-1 ${
                    c.done ? 'line-through text-slate-400' : 'text-slate-800'
                  }`}
                >
                  {c.item}
                </span>
                {c.requiresSignStamp && (
                  <span className="text-xs text-slate-500 whitespace-nowrap">
                    Sign &amp; stamp
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
