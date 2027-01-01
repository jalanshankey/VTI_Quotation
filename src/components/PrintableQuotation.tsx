import {
  CompanyEntity,
  QuotationRecord,
  SignatoryProfile,
  ValveFamily,
} from '../types/vti';
import { FAMILY_META } from '../data/vtiDefaults';
import {
  formatNumber,
  getFamilyQuoteRef,
  getQuoteTotals,
  groupItemsByFamily,
} from '../utils/quoteHelpers';

interface PrintableQuotationProps {
  quote: QuotationRecord;
  entity: CompanyEntity;
  signatory: SignatoryProfile;
  mode: 'technical' | 'techno_commercial';
  selectedFamily: ValveFamily | 'ALL';
  layoutMode?: 'combined' | 'by_family';
}

export function PrintableQuotation({
  quote,
  entity,
  signatory,
  mode,
  selectedFamily,
  layoutMode = 'combined',
}: PrintableQuotationProps) {
  const baseOfferRef =
    quote.revisionNo > 0 ? `${quote.baseRef} Rev ${quote.revisionNo}` : quote.baseRef;

  const renderHeaderAndMeta = (subtitleLabel: string, offerRef: string) => (
    <>
      {/* VTI Letterhead Header */}
      <div className="flex items-start justify-between gap-4 border-b-2 border-slate-900 pb-3 mb-3">
        <div className="flex items-center gap-3">
          <div className="bg-[#0b1a36] rounded px-2 py-1.5 shrink-0 flex items-center justify-center">
            <img
              src="/assets/aistudio/logo_png_6e333f83.jpeg"
              alt="VTI Group logo"
              className="h-7 w-auto object-contain mix-blend-lighten"
            />
          </div>
          <div>
            <div className="text-lg font-bold tracking-tight text-slate-900 leading-tight font-display">
              {entity.companyName}
            </div>
            <div className="text-[11px] italic text-slate-600">{entity.tagline}</div>
            <div className="text-[10px] font-semibold tracking-wider text-blue-900 mt-0.5">
              {entity.regions}
            </div>
          </div>
        </div>

        <div className="text-right">
          <div className="text-[10px] font-semibold text-slate-700 tracking-wide">
            {entity.certifications.join('  ·  ')}
          </div>
          <div className="text-[11px] font-semibold text-blue-900 mt-1">
            {mode === 'technical' ? 'TECHNICAL BID' : 'TECHNO-COMMERCIAL BID'}
            {subtitleLabel ? `  ·  ${subtitleLabel}` : ''}
          </div>
        </div>
      </div>

      {/* 3-Column Quote Metadata Grid */}
      <div className="grid grid-cols-3 gap-3 text-[9.5px] leading-snug mb-3 border border-slate-300 p-2.5 bg-slate-50/60">
        <div className="pr-2 border-r border-slate-300">
          <div className="font-semibold text-slate-900">
            Company: {quote.customerCompany || '-'}
          </div>
          {quote.customerAddress ? (
            <div className="text-slate-700">{quote.customerAddress}</div>
          ) : null}
          <div className="mt-1">
            <span className="font-semibold">Kind Attn:</span> {quote.contactName || '-'}
          </div>
          <div>
            <span className="font-semibold">Email:</span> {quote.contactEmail || '-'}
          </div>
          <div>
            <span className="font-semibold">Phone:</span> {quote.contactPhone || '-'}
          </div>
        </div>

        <div className="pr-2 border-r border-slate-300">
          <div>
            <span className="font-semibold">VTI Quotation Ref:</span>{' '}
            <span className="font-mono font-semibold text-slate-900">{offerRef}</span>
          </div>
          <div>
            <span className="font-semibold">Quote Date:</span> {quote.quoteDate}
          </div>
          <div>
            <span className="font-semibold">Enquiry Ref:</span> {quote.enquiryRef || '-'}
          </div>
          {quote.projectName && (
            <div>
              <span className="font-semibold">Project:</span> {quote.projectName}
            </div>
          )}
          <div>
            <span className="font-semibold">Enquiry Date:</span> {quote.enquiryDate}
          </div>
          {quote.revisionNo > 0 && (
            <div className="font-semibold text-amber-800 mt-0.5">
              Revision {quote.revisionNo}
              {quote.previousOfferRef ? ` (supersedes ${quote.previousOfferRef})` : ''}
            </div>
          )}
        </div>

        <div>
          <div>
            <span className="font-semibold">Price Basis:</span> {quote.terms.priceBasis}
          </div>
          <div>
            <span className="font-semibold">Delivery:</span> {quote.terms.delivery}
          </div>
          <div>
            <span className="font-semibold">Payment:</span> {quote.terms.paymentTerms}
          </div>
          <div>
            <span className="font-semibold">Taxes:</span> {quote.terms.taxes}
          </div>
          <div>
            <span className="font-semibold">Guarantee:</span> {quote.terms.guarantee}
          </div>
          <div>
            <span className="font-semibold">Freight:</span> {quote.terms.freightCharges}
          </div>
          <div>
            <span className="font-semibold">Validity:</span> {quote.terms.quoteValidity}
          </div>
        </div>
      </div>
    </>
  );

  const renderNotesAndSignatory = () => (
    <div className="mt-3 border border-slate-300 p-2.5 text-[8.5px] leading-snug">
      <div className="font-semibold text-slate-900 mb-1">NOTE:</div>
      <ol className="list-decimal list-inside space-y-0.5 text-slate-700">
        {quote.notes.map((note, idx) => (
          <li key={idx}>{note}</li>
        ))}
      </ol>

      <div className="mt-3 pt-2 border-t border-slate-300 flex items-end justify-between gap-4">
        <div className="text-slate-700">
          <div className="font-semibold text-slate-900">Thanks &amp; Regards,</div>
          <div className="font-semibold text-slate-900 mt-0.5">{signatory.name}</div>
          <div>{signatory.designation}</div>
          <div>
            Email: {signatory.email} · Mobile: {signatory.phone}
          </div>
          <div className="mt-0.5">
            {entity.worksLabel}: {entity.address}
          </div>
        </div>
        <div className="text-right text-slate-600 shrink-0">
          <div className="font-semibold text-slate-900">
            PREPARED BY: {quote.preparedBy || 'MANASI'}
          </div>
          <div>Rev No. &amp; Rev Date: {quote.docRevNo}</div>
        </div>
      </div>
    </div>
  );

  if (layoutMode === 'combined') {
    const totals = getQuoteTotals(quote.items);

    return (
      <div className="print-sheet bg-white text-slate-900 border border-slate-200 rounded-lg p-6 shadow-sm">
        <section>
          {renderHeaderAndMeta('', baseOfferRef)}

          <div className="overflow-x-auto">
            <table className="print-table w-full border-collapse table-fixed text-[8px] leading-tight">
              <colgroup>
                <col style={{ width: '2.5%' }} />
                <col style={{ width: '9.5%' }} />
                <col style={{ width: '3.8%' }} />
                <col style={{ width: '8.0%' }} />
                <col style={{ width: '2.8%' }} />
                <col style={{ width: '4.4%' }} />
                <col style={{ width: '4.6%' }} />
                <col style={{ width: '4.5%' }} />
                <col style={{ width: '4.2%' }} />
                <col style={{ width: '3.8%' }} />
                <col style={{ width: '5.4%' }} />
                <col style={{ width: '5.5%' }} />
                <col style={{ width: '4.7%' }} />
                <col style={{ width: '4.8%' }} />
                <col style={{ width: '4.6%' }} />
                <col style={{ width: '4.6%' }} />
                <col style={{ width: '5.8%' }} />
                <col style={{ width: '7.9%' }} />
                <col style={{ width: '4.3%' }} />
                <col style={{ width: '4.3%' }} />
              </colgroup>

              <thead>
                <tr className="bg-slate-100 text-slate-900">
                  <th className="border border-slate-400 p-1 text-center font-semibold">SR.</th>
                  <th className="border border-slate-400 p-1 text-left font-semibold">
                    TAG / MAT. / VTI CODE
                  </th>
                  <th className="border border-slate-400 p-1 text-left font-semibold">MAKE</th>
                  <th className="border border-slate-400 p-1 text-left font-semibold">VALVE TYPE</th>
                  <th className="border border-slate-400 p-1 text-right font-semibold">QTY</th>
                  <th className="border border-slate-400 p-1 text-left font-semibold">APP.</th>
                  <th className="border border-slate-400 p-1 text-left font-semibold">DESIGN</th>
                  <th className="border border-slate-400 p-1 text-left font-semibold">TEST</th>
                  <th className="border border-slate-400 p-1 text-left font-semibold">SIZE</th>
                  <th className="border border-slate-400 p-1 text-left font-semibold">CLASS</th>
                  <th className="border border-slate-400 p-1 text-left font-semibold">END CONN.</th>
                  <th className="border border-slate-400 p-1 text-left font-semibold">BODY</th>
                  <th className="border border-slate-400 p-1 text-left font-semibold">SIDE PIECE</th>
                  <th className="border border-slate-400 p-1 text-left font-semibold">OBTURATOR</th>
                  <th className="border border-slate-400 p-1 text-left font-semibold">SEAT / SEAL</th>
                  <th className="border border-slate-400 p-1 text-left font-semibold">SHAFT / STEM</th>
                  <th className="border border-slate-400 p-1 text-left font-semibold">OPERATION</th>
                  <th className="border border-slate-400 p-1 text-left font-semibold">ADDITIONAL REQ.</th>
                  <th className="border border-slate-400 p-1 text-right font-semibold">
                    UNIT ({quote.currency})
                  </th>
                  <th className="border border-slate-400 p-1 text-right font-semibold">
                    TOTAL ({quote.currency})
                  </th>
                </tr>
              </thead>

              <tbody>
                {quote.items.map((item, idx) => {
                  const unitDisplay = item.isRegret
                    ? 'REGRET'
                    : mode === 'technical'
                      ? 'QUOTED'
                      : item.unitPrice !== null
                        ? formatNumber(item.unitPrice, quote.currency)
                        : '-';
                  const totalDisplay = item.isRegret
                    ? 'REGRET'
                    : mode === 'technical'
                      ? 'QUOTED'
                      : item.unitPrice !== null
                        ? formatNumber(item.unitPrice * item.qty, quote.currency)
                        : '-';

                  const extraDetails = [
                    item.additionalRequirement,
                    item.location && item.family === 'SLUICE_GATE' ? `Loc: ${item.location}` : '',
                    item.waterLevelMm ? `WL: ${item.waterLevelMm} mm` : '',
                    item.platformLevelMm ? `Platform: ${item.platformLevelMm} mm` : '',
                    item.remarks && !item.additionalRequirement.includes(item.remarks)
                      ? item.remarks
                      : '',
                  ]
                    .filter(Boolean)
                    .join(' · ');

                  return (
                    <tr key={item.id} className={item.isRegret ? 'bg-slate-50 text-slate-500' : ''}>
                      <td className="border border-slate-300 p-1 text-center font-mono tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="border border-slate-300 p-1 font-mono break-all text-[6.5px] leading-snug">
                        <div>
                          <span className="font-sans font-semibold text-slate-600">Tag:</span>{' '}
                          {item.tagNo || '-'}
                        </div>
                        {item.materialCode && (
                          <div>
                            <span className="font-sans font-semibold text-slate-600">Mat:</span>{' '}
                            {item.materialCode}
                          </div>
                        )}
                        {item.vtiCode && (
                          <div className="font-semibold text-blue-900">
                            <span className="font-sans text-slate-600">VTI:</span> {item.vtiCode}
                          </div>
                        )}
                      </td>
                      <td className="border border-slate-300 p-1">{item.valveMake}</td>
                      <td className="border border-slate-300 p-1">{item.valveType}</td>
                      <td className="border border-slate-300 p-1 text-right font-mono tabular-nums">
                        {item.qty}
                      </td>
                      <td className="border border-slate-300 p-1">
                        {item.application && item.application !== 'NIL'
                          ? item.application
                          : item.location || item.application || '-'}
                      </td>
                      <td className="border border-slate-300 p-1">{item.designStd}</td>
                      <td className="border border-slate-300 p-1">{item.testingStd}</td>
                      <td className="border border-slate-300 p-1 font-mono">{item.size}</td>
                      <td className="border border-slate-300 p-1 font-mono">{item.ratingClass}</td>
                      <td className="border border-slate-300 p-1">{item.endConnection}</td>
                      <td className="border border-slate-300 p-1">{item.bodyCover}</td>
                      <td className="border border-slate-300 p-1">{item.sidePiece || '-'}</td>
                      <td className="border border-slate-300 p-1">{item.trimPrimary}</td>
                      <td className="border border-slate-300 p-1">{item.trimSeat}</td>
                      <td className="border border-slate-300 p-1">
                        {item.family === 'PLUG' ? '-' : item.trimSecondary || '-'}
                      </td>
                      <td className="border border-slate-300 p-1">{item.operation}</td>
                      <td className="border border-slate-300 p-1">{extraDetails}</td>
                      <td className="border border-slate-300 p-1 text-right font-mono tabular-nums">
                        {unitDisplay}
                      </td>
                      <td className="border border-slate-300 p-1 text-right font-mono tabular-nums font-semibold">
                        {totalDisplay}
                      </td>
                    </tr>
                  );
                })}

                <tr className="bg-slate-100 font-semibold text-slate-900">
                  <td className="border border-slate-400 p-1 text-right" colSpan={4}>
                    TOTAL QTY
                  </td>
                  <td className="border border-slate-400 p-1 text-right font-mono tabular-nums">
                    {totals.totalQty}
                  </td>
                  <td className="border border-slate-400 p-1 text-right" colSpan={14}>
                    TOTAL ({quote.currency})
                  </td>
                  <td className="border border-slate-400 p-1 text-right font-mono tabular-nums">
                    {mode === 'technical'
                      ? 'QUOTED'
                      : formatNumber(totals.totalValue, quote.currency)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {renderNotesAndSignatory()}
        </section>
      </div>
    );
  }

  const groups = groupItemsByFamily(quote.items).filter(
    (g) => selectedFamily === 'ALL' || g.family === selectedFamily
  );

  return (
    <div className="print-sheet bg-white text-slate-900 border border-slate-200 rounded-lg p-6 shadow-sm">
      {groups.map((group, groupIndex) => {
        const meta = FAMILY_META[group.family];
        const isSluice = group.family === 'SLUICE_GATE';
        const totals = getQuoteTotals(group.items);
        const offerRef = getFamilyQuoteRef(quote.baseRef, quote.revisionNo, group.family);

        return (
          <section
            key={group.family}
            className={groupIndex > 0 ? 'print-page-break mt-10 pt-8 border-t border-slate-300' : ''}
          >
            {renderHeaderAndMeta(meta.label.toUpperCase(), offerRef)}

            {/* Family Table — Fixed Column Layout Prevents Orphaned Columns in PDF */}
            <div className="overflow-x-auto">
              <table className="print-table w-full border-collapse table-fixed text-[8.5px] leading-tight">
                {isSluice ? (
                  <colgroup>
                    <col style={{ width: '4%' }} />
                    <col style={{ width: '11%' }} />
                    <col style={{ width: '16%' }} />
                    <col style={{ width: '10%' }} />
                    <col style={{ width: '5%' }} />
                    <col style={{ width: '15%' }} />
                    <col style={{ width: '7%' }} />
                    <col style={{ width: '7%' }} />
                    <col style={{ width: '11%' }} />
                    <col style={{ width: '7%' }} />
                    <col style={{ width: '7%' }} />
                  </colgroup>
                ) : (
                  <colgroup>
                    <col style={{ width: '3%' }} />
                    <col style={{ width: '9.5%' }} />
                    <col style={{ width: '4.5%' }} />
                    <col style={{ width: '8.5%' }} />
                    <col style={{ width: '3%' }} />
                    <col style={{ width: '4.5%' }} />
                    <col style={{ width: '5%' }} />
                    <col style={{ width: '5%' }} />
                    <col style={{ width: '4%' }} />
                    <col style={{ width: '4%' }} />
                    <col style={{ width: '7%' }} />
                    <col style={{ width: '6.5%' }} />
                    <col style={{ width: '4.5%' }} />
                    <col style={{ width: '4.5%' }} />
                    {meta.trimSecondaryLabel && <col style={{ width: '4.5%' }} />}
                    <col style={{ width: '6.5%' }} />
                    <col style={{ width: meta.trimSecondaryLabel ? '7%' : '11.5%' }} />
                    <col style={{ width: '4.2%' }} />
                    <col style={{ width: '4.3%' }} />
                  </colgroup>
                )}

                <thead>
                  {isSluice ? (
                    <tr className="bg-slate-100 text-slate-900">
                      <th className="border border-slate-400 p-1 text-center font-semibold">SR.</th>
                      <th className="border border-slate-400 p-1 text-left font-semibold">
                        TAG / MAT. / VTI CODE
                      </th>
                      <th className="border border-slate-400 p-1 text-left font-semibold">EQUIPMENT</th>
                      <th className="border border-slate-400 p-1 text-left font-semibold">SIZE (W x H mm)</th>
                      <th className="border border-slate-400 p-1 text-right font-semibold">QTY</th>
                      <th className="border border-slate-400 p-1 text-left font-semibold">LOCATION</th>
                      <th className="border border-slate-400 p-1 text-right font-semibold">WATER LVL (mm)</th>
                      <th className="border border-slate-400 p-1 text-right font-semibold">PLATFORM (mm)</th>
                      <th className="border border-slate-400 p-1 text-left font-semibold">SPEC / MOC</th>
                      <th className="border border-slate-400 p-1 text-right font-semibold">
                        UNIT ({quote.currency})
                      </th>
                      <th className="border border-slate-400 p-1 text-right font-semibold">
                        TOTAL ({quote.currency})
                      </th>
                    </tr>
                  ) : (
                    <tr className="bg-slate-100 text-slate-900">
                      <th className="border border-slate-400 p-1 text-center font-semibold">SR.</th>
                      <th className="border border-slate-400 p-1 text-left font-semibold">
                        TAG / MAT. / VTI CODE
                      </th>
                      <th className="border border-slate-400 p-1 text-left font-semibold">MAKE</th>
                      <th className="border border-slate-400 p-1 text-left font-semibold">VALVE TYPE</th>
                      <th className="border border-slate-400 p-1 text-right font-semibold">QTY</th>
                      <th className="border border-slate-400 p-1 text-left font-semibold">APP.</th>
                      <th className="border border-slate-400 p-1 text-left font-semibold">DESIGN</th>
                      <th className="border border-slate-400 p-1 text-left font-semibold">TEST</th>
                      <th className="border border-slate-400 p-1 text-left font-semibold">SIZE</th>
                      <th className="border border-slate-400 p-1 text-left font-semibold">CLASS</th>
                      <th className="border border-slate-400 p-1 text-left font-semibold">END CONN.</th>
                      <th className="border border-slate-400 p-1 text-left font-semibold">{meta.bodyLabel}</th>
                      <th className="border border-slate-400 p-1 text-left font-semibold">{meta.trimPrimaryLabel}</th>
                      <th className="border border-slate-400 p-1 text-left font-semibold">{meta.trimSeatLabel}</th>
                      {meta.trimSecondaryLabel && (
                        <th className="border border-slate-400 p-1 text-left font-semibold">
                          {meta.trimSecondaryLabel}
                        </th>
                      )}
                      <th className="border border-slate-400 p-1 text-left font-semibold">OPERATION</th>
                      <th className="border border-slate-400 p-1 text-left font-semibold">ADDITIONAL REQ.</th>
                      <th className="border border-slate-400 p-1 text-right font-semibold">
                        UNIT ({quote.currency})
                      </th>
                      <th className="border border-slate-400 p-1 text-right font-semibold">
                        TOTAL ({quote.currency})
                      </th>
                    </tr>
                  )}
                </thead>

                <tbody>
                  {group.items.map((item, idx) => {
                    const unitDisplay = item.isRegret
                      ? 'REGRET'
                      : mode === 'technical'
                        ? 'QUOTED'
                        : item.unitPrice !== null
                          ? formatNumber(item.unitPrice, quote.currency)
                          : '-';
                    const totalDisplay = item.isRegret
                      ? 'REGRET'
                      : mode === 'technical'
                        ? 'QUOTED'
                        : item.unitPrice !== null
                          ? formatNumber(item.unitPrice * item.qty, quote.currency)
                          : '-';

                    if (isSluice) {
                      return (
                        <tr key={item.id} className={item.isRegret ? 'bg-slate-50 text-slate-500' : ''}>
                          <td className="border border-slate-300 p-1 text-center font-mono tabular-nums">
                            {idx + 1}
                          </td>
                          <td className="border border-slate-300 p-1 font-mono break-all text-[6.5px] leading-snug">
                            <div>
                              <span className="font-sans font-semibold text-slate-600">Tag:</span>{' '}
                              {item.tagNo || '-'}
                            </div>
                            {item.materialCode && (
                              <div>
                                <span className="font-sans font-semibold text-slate-600">Mat:</span>{' '}
                                {item.materialCode}
                              </div>
                            )}
                            {item.vtiCode && (
                              <div className="font-semibold text-blue-900">
                                <span className="font-sans text-slate-600">VTI:</span>{' '}
                                {item.vtiCode}
                              </div>
                            )}
                          </td>
                          <td className="border border-slate-300 p-1">{item.valveType}</td>
                          <td className="border border-slate-300 p-1 font-mono">{item.size}</td>
                          <td className="border border-slate-300 p-1 text-right font-mono tabular-nums">
                            {item.qty}
                          </td>
                          <td className="border border-slate-300 p-1">{item.location || '-'}</td>
                          <td className="border border-slate-300 p-1 text-right font-mono tabular-nums">
                            {item.waterLevelMm ?? '-'}
                          </td>
                          <td className="border border-slate-300 p-1 text-right font-mono tabular-nums">
                            {item.platformLevelMm ?? '-'}
                          </td>
                          <td className="border border-slate-300 p-1">{item.bodyCover}</td>
                          <td className="border border-slate-300 p-1 text-right font-mono tabular-nums">
                            {unitDisplay}
                          </td>
                          <td className="border border-slate-300 p-1 text-right font-mono tabular-nums font-semibold">
                            {totalDisplay}
                          </td>
                        </tr>
                      );
                    }

                    return (
                      <tr key={item.id} className={item.isRegret ? 'bg-slate-50 text-slate-500' : ''}>
                        <td className="border border-slate-300 p-1 text-center font-mono tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="border border-slate-300 p-1 font-mono break-all text-[6.5px] leading-snug">
                          <div>
                            <span className="font-sans font-semibold text-slate-600">Tag:</span>{' '}
                            {item.tagNo || '-'}
                          </div>
                          {item.materialCode && (
                            <div>
                              <span className="font-sans font-semibold text-slate-600">Mat:</span>{' '}
                              {item.materialCode}
                            </div>
                          )}
                          {item.vtiCode && (
                            <div className="font-semibold text-blue-900">
                              <span className="font-sans text-slate-600">VTI:</span>{' '}
                              {item.vtiCode}
                            </div>
                          )}
                        </td>
                        <td className="border border-slate-300 p-1">{item.valveMake}</td>
                        <td className="border border-slate-300 p-1">{item.valveType}</td>
                        <td className="border border-slate-300 p-1 text-right font-mono tabular-nums">
                          {item.qty}
                        </td>
                        <td className="border border-slate-300 p-1">{item.application}</td>
                        <td className="border border-slate-300 p-1">{item.designStd}</td>
                        <td className="border border-slate-300 p-1">{item.testingStd}</td>
                        <td className="border border-slate-300 p-1 font-mono">{item.size}</td>
                        <td className="border border-slate-300 p-1 font-mono">{item.ratingClass}</td>
                        <td className="border border-slate-300 p-1">{item.endConnection}</td>
                        <td className="border border-slate-300 p-1">{item.bodyCover}</td>
                        <td className="border border-slate-300 p-1">{item.trimPrimary}</td>
                        <td className="border border-slate-300 p-1">{item.trimSeat}</td>
                        {meta.trimSecondaryLabel && (
                          <td className="border border-slate-300 p-1">{item.trimSecondary}</td>
                        )}
                        <td className="border border-slate-300 p-1">{item.operation}</td>
                        <td className="border border-slate-300 p-1">{item.additionalRequirement}</td>
                        <td className="border border-slate-300 p-1 text-right font-mono tabular-nums">
                          {unitDisplay}
                        </td>
                        <td className="border border-slate-300 p-1 text-right font-mono tabular-nums font-semibold">
                          {totalDisplay}
                        </td>
                      </tr>
                    );
                  })}

                  {/* Auto-summed Footer Row */}
                  <tr className="bg-slate-100 font-semibold text-slate-900">
                    <td
                      className="border border-slate-400 p-1 text-right"
                      colSpan={4}
                    >
                      TOTAL QTY
                    </td>
                    <td className="border border-slate-400 p-1 text-right font-mono tabular-nums">
                      {totals.totalQty}
                    </td>
                    <td
                      className="border border-slate-400 p-1 text-right"
                      colSpan={isSluice ? 5 : meta.trimSecondaryLabel ? 13 : 12}
                    >
                      TOTAL ({quote.currency})
                    </td>
                    <td className="border border-slate-400 p-1 text-right font-mono tabular-nums">
                      {mode === 'technical'
                        ? 'QUOTED'
                        : formatNumber(totals.totalValue, quote.currency)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {renderNotesAndSignatory()}
          </section>
        );
      })}
    </div>
  );
}
