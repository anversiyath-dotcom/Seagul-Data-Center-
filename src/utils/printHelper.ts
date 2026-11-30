import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  VisaFollowup,
  TicketFollowup,
  CompanyProfile,
  DEFAULT_COMPANY_PROFILE,
} from '../types';
import { normalizeToFullDate } from './imageUrlHelpers';
import { isPaidPaymentStatus, isPartialPaymentStatus } from './paymentUtils';

const STAGE_ID = 'seagull-print-stage';

/**
 * Mounts a clean static clone of `#printable-visa-receipt` or `#printable-letterhead`
 * directly under `document.body`, hides `#root` with `display: none` during `@media print`,
 * and invokes `window.print()` so multi-page 40+ row invoices never clip or print blank.
 */
export function printElementById(elementId: string, documentTitle?: string): boolean {
  if (typeof document === 'undefined' || typeof window === 'undefined') return false;
  const sourceEl = document.getElementById(elementId);
  if (!sourceEl) {
    try {
      window.print();
    } catch {
      return false;
    }
    return false;
  }

  // Remove any stale print stage before cloning
  const prevStage = document.getElementById(STAGE_ID);
  if (prevStage && prevStage.parentNode) {
    prevStage.parentNode.removeChild(prevStage);
  }

  const stage = document.createElement('div');
  stage.id = STAGE_ID;

  const clone = sourceEl.cloneNode(true) as HTMLElement;
  clone.removeAttribute('id');
  clone.setAttribute('data-printable-clone', elementId);
  // Strip screen-only shadow/border/height constraints on the clone
  clone.style.minHeight = '0';
  clone.style.overflow = 'visible';
  clone.style.display = 'block';
  clone.style.boxShadow = 'none';
  clone.style.border = 'none';
  clone.style.maxWidth = '100%';
  clone.style.width = '100%';
  clone.style.margin = '0';
  clone.style.padding = '0';

  stage.appendChild(clone);
  document.body.appendChild(stage);
  document.body.classList.add('printing-stage-active');

  const originalTitle = document.title;
  if (documentTitle) {
    document.title = documentTitle;
  }

  const cleanup = () => {
    document.body.classList.remove('printing-stage-active');
    if (documentTitle) {
      document.title = originalTitle;
    }
    const activeStage = document.getElementById(STAGE_ID);
    if (activeStage && activeStage.parentNode) {
      activeStage.parentNode.removeChild(activeStage);
    }
    window.removeEventListener('afterprint', cleanup);
  };

  window.addEventListener('afterprint', cleanup);

  // Allow 1 animation frame for cloned DOM & SVG layout before opening Print dialog
  requestAnimationFrame(() => {
    setTimeout(() => {
      try {
        window.print();
      } catch (err) {
        console.warn('Browser print dialog blocked or unavailable:', err);
        cleanup();
      }
    }, 60);
  });

  return true;
}

const parseMoneyVal = (val: unknown): number | undefined => {
  if (typeof val === 'number' && !isNaN(val)) return val;
  if (typeof val === 'string' && val.trim() !== '' && !isNaN(Number(val))) return Number(val);
  return undefined;
};

const formatMoney = (amount: number): string =>
  amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * Direct vector A4 multi-page PDF download for Visa / Service Group Invoices (works even inside sandboxed iframes).
 */
export function downloadVisaGroupPdf(params: {
  visa: VisaFollowup;
  allVisas?: VisaFollowup[];
  selectedVisas?: VisaFollowup[];
  printAsGroup?: boolean;
  companyProfile?: CompanyProfile;
}): void {
  const {
    visa,
    allVisas = [],
    selectedVisas,
    printAsGroup = true,
    companyProfile = DEFAULT_COMPANY_PROFILE,
  } = params;

  const hasCustomSelection = Boolean(printAsGroup && Array.isArray(selectedVisas) && selectedVisas.length > 0);
  const groupSiblings = !printAsGroup
    ? []
    : hasCustomSelection
    ? (selectedVisas || [])
    : visa.groupId && allVisas.length > 0
    ? allVisas
        .filter((item) => item.groupId === visa.groupId)
        .sort((a, b) => (a.groupMemberIndex || 999) - (b.groupMemberIndex || 999))
    : [];

  const normalizePass = (p?: string) => (p || '').trim().toUpperCase();
  const isPlaceholderPass = (p: string) =>
    !p || ['N/A', 'NA', 'NONE', 'PENDING', 'TBD', '-', '—'].includes(p);

  const seenIds = new Set<string>();
  const seenPassports = new Set<string>();
  const applicants: Array<{
    fullName: string;
    dob?: string;
    passportNo: string;
    passportExpiry: string;
    nationality: string;
    fileRef: string;
    status: string;
    sellingPrice?: number;
    paymentStatus?: string;
  }> = [];

  const pushEntry = (
    id: string,
    entry: (typeof applicants)[number],
    allowSamePassport: boolean
  ) => {
    if (seenIds.has(id)) return;
    const norm = normalizePass(entry.passportNo);
    if (!allowSamePassport && !isPlaceholderPass(norm) && seenPassports.has(norm)) return;
    seenIds.add(id);
    if (!isPlaceholderPass(norm)) seenPassports.add(norm);
    applicants.push(entry);
  };

  if (printAsGroup && groupSiblings.length > 0) {
    groupSiblings.forEach((sib, idx) => {
      pushEntry(
        sib.id || `sib-${idx}`,
        {
          fullName: `${sib.lastName || ''} ${sib.firstName || ''}`.trim() || `APPLICANT ${idx + 1}`,
          dob: sib.dob,
          passportNo: sib.passportNo || 'N/A',
          passportExpiry: sib.passportExpiry || 'N/A',
          nationality: sib.nationality || 'SRI LANKAN',
          fileRef: sib.icpFileNo || sib.unifiedNumber || '—',
          status: sib.status || 'In Process',
          sellingPrice: parseMoneyVal(sib.sellingPrice) ?? parseMoneyVal(sib.sellingPerPax),
          paymentStatus: sib.paymentStatus,
        },
        true
      );
    });
  } else {
    pushEntry(
      visa.id || 'lead-0',
      {
        fullName: `${visa.lastName || ''} ${visa.firstName || ''}`.trim() || 'Valued Customer',
        dob: visa.dob,
        passportNo: visa.passportNo || 'N/A',
        passportExpiry: visa.passportExpiry || 'N/A',
        nationality: visa.nationality || 'SRI LANKAN',
        fileRef: visa.icpFileNo || visa.unifiedNumber || '—',
        status: visa.status || 'In Process',
        sellingPrice: parseMoneyVal(visa.sellingPrice) ?? parseMoneyVal(visa.sellingPerPax),
        paymentStatus: visa.paymentStatus,
      },
      false
    );
  }

  if (printAsGroup && !hasCustomSelection && Array.isArray(visa.groupMembers) && visa.groupMembers.length > 0) {
    visa.groupMembers.forEach((m, idx) => {
      pushEntry(
        m.id || `gm-${idx}`,
        {
          fullName: `${m.lastName || ''} ${m.firstName || ''}`.trim() || `Applicant ${idx + 1}`,
          dob: m.dob,
          passportNo: m.passportNo || 'N/A',
          passportExpiry: m.passportExpiry || 'N/A',
          nationality: m.nationality || visa.nationality || 'SRI LANKAN',
          fileRef: m.icpFileNo || m.unifiedNumber || '—',
          status: visa.status || 'In Process',
          sellingPrice: parseMoneyVal(visa.sellingPerPax) ?? parseMoneyVal(visa.sellingPrice),
        },
        false
      );
    });
  }

  const totalCount = applicants.length;
  const isGroup = Boolean(printAsGroup && (hasCustomSelection || visa.isGroup || totalCount > 1) && totalCount > 1);
  const curr = visa.currency || 'AED';

  let totalCharges = 0;
  let paidAmount = 0;
  let paidCount = 0;
  let partialCount = 0;

  if (!isGroup) {
    totalCharges = parseMoneyVal(visa.sellingPrice) ?? 0;
    if (visa.paymentStatus === 'Paid') paidAmount = totalCharges;
  } else if (groupSiblings.length > 1) {
    const fallbackPax = parseMoneyVal(visa.sellingPerPax) ?? parseMoneyVal(visa.sellingPrice) ?? 0;
    groupSiblings.forEach((sib) => {
      const p = parseMoneyVal(sib.sellingPrice) ?? parseMoneyVal(sib.sellingPerPax) ?? fallbackPax;
      totalCharges += p;
      if (sib.paymentStatus === 'Paid') {
        paidAmount += p;
        paidCount += 1;
      } else if (sib.paymentStatus === 'Partially Paid') {
        partialCount += 1;
      }
    });
  } else {
    const perPax = parseMoneyVal(visa.sellingPerPax) ?? parseMoneyVal(visa.sellingPrice) ?? 0;
    const rawTotal = parseMoneyVal(visa.sellingPrice);
    totalCharges =
      visa.pricingMode === 'per_pax' || (parseMoneyVal(visa.sellingPerPax) !== undefined && rawTotal === parseMoneyVal(visa.sellingPerPax))
        ? perPax * totalCount
        : rawTotal ?? perPax * totalCount;
    if (visa.paymentStatus === 'Paid') paidAmount = totalCharges;
  }

  const balanceDue = Math.max(0, totalCharges - paidAmount);
  const perPaxRate = totalCount > 0 ? totalCharges / totalCount : totalCharges;
  const derivedStatus = !isGroup
    ? visa.paymentStatus || 'Pending'
    : groupSiblings.length > 1
    ? paidCount === groupSiblings.length
      ? 'Paid'
      : paidCount > 0 || partialCount > 0
      ? 'Partially Paid'
      : 'Pending'
    : visa.paymentStatus || 'Pending';

  const receiptNo = isGroup
    ? `INV-GRP-${(visa.groupId || visa.id || '0000').slice(-5).toUpperCase()}-${totalCount}PAX`
    : `INV-VR-${(visa.passportNo || '00000').slice(-5).toUpperCase()}-${(visa.id || '000').slice(-4).toUpperCase()}`;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Header Banner
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 28, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.text('SEAGULL GLOBAL TRAVEL & TOURISM', 12, 11);
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.text(`Negombo: ${companyProfile.negomboAddress || 'Negombo'} | ${companyProfile.negomboPhone || ''}`, 12, 17);
  doc.text(`Dubai: ${companyProfile.dubaiAddress || 'Dubai'} | ${companyProfile.dubaiPhone || ''}`, 12, 22);

  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(147, 197, 253);
  doc.text(`INVOICE # ${receiptNo}`, pageWidth - 12, 11, { align: 'right' });
  doc.setTextColor(226, 232, 240);
  doc.setFont('helvetica', 'normal');
  doc.text(`Issued: ${new Date().toLocaleDateString('en-GB')}`, pageWidth - 12, 17, { align: 'right' });
  doc.text(`Branch: ${visa.branch === 'Dubai' ? 'Dubai Branch' : 'Negombo Branch'}`, pageWidth - 12, 22, { align: 'right' });

  // Title + Meta Box
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(13);
  doc.setFont('helvetica', 'bold');
  doc.text(
    isGroup ? `CONSOLIDATED GROUP INVOICE & RECEIPT (${totalCount} APPLICANTS)` : 'VISA INVOICE & RECORDING RECEIPT',
    12,
    36
  );

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text(`Bill To: ${visa.customer || 'Direct Customer'} (${visa.customerType || 'Direct'})`, 12, 42);
  doc.text(`Service / Category: ${visa.visaCategory || 'Visa Service'}  |  Destination: ${visa.destinationCountry || 'UAE'}`, 12, 47);
  doc.text(
    `Submission: ${normalizeToFullDate(visa.submissionDate) || visa.submissionDate || 'Recorded'}  |  Entry: ${
      visa.entryDate && visa.entryDate !== 'N/A' ? normalizeToFullDate(visa.entryDate) : 'Pending'
    }${visa.groupName ? `  |  Group: ${visa.groupName}` : ''}`,
    12,
    52
  );

  // Emerald Proof Strip
  doc.setFillColor(6, 78, 59);
  doc.roundedRect(12, 56, pageWidth - 24, 9, 1.5, 1.5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.text(
    `VERIFIED GROUP BILLING: ${totalCount} OF ${totalCount} APPLICANTS INCLUDED IN ONE BILL`,
    15,
    61.8
  );
  doc.text(`TOTAL: ${curr} ${formatMoney(totalCharges)}`, pageWidth - 15, 61.8, { align: 'right' });

  const tableRows = applicants.map((m, idx) => [
    String(idx + 1),
    m.dob ? `${m.fullName}\nDOB: ${normalizeToFullDate(m.dob)}` : m.fullName,
    `${m.passportNo}\nExp: ${m.passportExpiry}`,
    m.nationality,
    m.fileRef,
    m.status,
    `${curr} ${formatMoney(typeof m.sellingPrice === 'number' ? m.sellingPrice : perPaxRate)}`,
  ]);

  autoTable(doc, {
    startY: 68,
    head: [['#', 'Applicant Full Name', 'Passport & Exp', 'Nationality', 'UID / File Ref', 'Status', 'Selling Price']],
    body: tableRows,
    foot: [[
      { content: `Total Amount for All ${totalCount} People (${totalCount} Applicants):`, colSpan: 6, styles: { halign: 'right', fontStyle: 'bold' } },
      { content: `${curr} ${formatMoney(totalCharges)}`, styles: { halign: 'right', fontStyle: 'bold' } },
    ]],
    theme: 'grid',
    styles: { fontSize: 7.5, cellPadding: 2, textColor: [30, 41, 59] },
    headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontStyle: 'bold' },
    footStyles: { fillColor: [15, 23, 42], textColor: [110, 231, 183], fontSize: 8.5, fontStyle: 'bold' },
    columnStyles: {
      0: { cellWidth: 9, halign: 'center' },
      6: { halign: 'right', cellWidth: 28 },
    },
    margin: { left: 12, right: 12, bottom: 18 },
    showHead: 'everyPage',
    showFoot: 'lastPage',
  });

  const finalY = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 120) + 6;
  const pageHeight = doc.internal.pageSize.getHeight();
  const summaryY = finalY + 26 > pageHeight ? (doc.addPage(), 16) : finalY;

  doc.setFillColor(239, 246, 255);
  doc.setDrawColor(147, 197, 253);
  doc.roundedRect(12, summaryY, pageWidth - 24, 18, 1.5, 1.5, 'FD');
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.text(`Total Selling Price (${totalCount} Pax): ${curr} ${formatMoney(totalCharges)}`, 16, summaryY + 7);
  doc.text(`Payment Status: ${derivedStatus}`, 16, summaryY + 13);
  doc.text(`Balance Due: ${curr} ${formatMoney(balanceDue)}`, pageWidth - 16, summaryY + 7, { align: 'right' });
  if (isGroup && perPaxRate > 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.text(`${curr} ${formatMoney(perPaxRate)} / person x ${totalCount}`, pageWidth - 16, summaryY + 13, { align: 'right' });
  }

  // Page numbers
  const pageCount = doc.getNumberOfPages();
  for (let p = 1; p <= pageCount; p++) {
    doc.setPage(p);
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Seagull Global Travel & Tourism • ${receiptNo} • Page ${p} of ${pageCount}`,
      pageWidth / 2,
      pageHeight - 8,
      { align: 'center' }
    );
  }

  doc.save(`${receiptNo}.pdf`);
}

/**
 * Direct vector A4 multi-page PDF download for Air Ticket Group Invoices.
 */
export function downloadTicketGroupPdf(params: {
  ticket: TicketFollowup;
  selectedTickets?: TicketFollowup[];
  printAsGroupInvoice?: boolean;
  hideRefundable?: boolean;
  companyProfile?: CompanyProfile;
}): void {
  const {
    ticket,
    selectedTickets,
    printAsGroupInvoice = true,
    hideRefundable = false,
    companyProfile = DEFAULT_COMPANY_PROFILE,
  } = params;

  const consolidatedTickets = selectedTickets && selectedTickets.length > 0 ? selectedTickets : [ticket];
  const hasMultiTicketSelection = consolidatedTickets.length > 1;
  const cur = ticket.currency || 'LKR';

  const travelers: Array<{
    name: string;
    ticketNo: string;
    passportNo: string;
    baggageCabin: string;
    sellingPrice: number;
  }> = [];

  consolidatedTickets.forEach((tkt, tIdx) => {
    const tktSell = tkt.sellingPrice !== undefined ? Number(tkt.sellingPrice) : (Number(tkt.totalRefundable) || 0);
    const tktTravelers = Array.isArray(tkt.travelers) && tkt.travelers.length > 0 ? tkt.travelers : [];
    const paxInRec = tktTravelers.length > 0 ? tktTravelers.length : (tkt.groupSize || 1);
    const perPax = tkt.sellingPerPax !== undefined ? Number(tkt.sellingPerPax) : (paxInRec > 0 ? tktSell / paxInRec : tktSell);

    if (tktTravelers.length > 0) {
      tktTravelers.forEach((trv, idx) => {
        travelers.push({
          name: trv.name || `PASSENGER ${travelers.length + 1}`,
          ticketNo: trv.ticketNo || tkt.tickets?.[idx] || tkt.tickets?.[0] || 'Pending',
          passportNo: trv.passportNo || '—',
          baggageCabin: `${tkt.baggageAllowance || '30 KG'} • ${tkt.cabinClass || 'Economy'}`,
          sellingPrice: trv.sellingPrice !== undefined ? Number(trv.sellingPrice) : perPax,
        });
      });
    } else {
      travelers.push({
        name: tkt.customer || `PASSENGER (${tkt.pnr || tIdx + 1})`,
        ticketNo: (Array.isArray(tkt.tickets) && tkt.tickets[0]) || 'Pending',
        passportNo: '—',
        baggageCabin: `${tkt.baggageAllowance || '30 KG'} • ${tkt.cabinClass || 'Economy'}`,
        sellingPrice: tktSell,
      });
    }
  });

  const paxCount = hasMultiTicketSelection ? travelers.length : Math.max(travelers.length, ticket.groupSize || 1);
  const isGroup = Boolean(hasMultiTicketSelection || ticket.isGroupBooking || paxCount > 1);

  const totalSelling = hasMultiTicketSelection
    ? consolidatedTickets.reduce((sum, t) => {
        const val = t.sellingPrice !== undefined ? Number(t.sellingPrice) : (Number(t.totalRefundable) || 0);
        return sum + (isNaN(val) ? 0 : val);
      }, 0)
    : ticket.sellingPrice !== undefined
    ? Number(ticket.sellingPrice)
    : Number(ticket.totalRefundable) || 0;

  const paidAmount = consolidatedTickets.reduce((sum, t) => {
    if (!isPaidPaymentStatus(t.paymentStatus)) return sum;
    const val = t.sellingPrice !== undefined ? Number(t.sellingPrice) : (Number(t.totalRefundable) || 0);
    return sum + (isNaN(val) ? 0 : val);
  }, 0);

  const allPaid = consolidatedTickets.every((t) => isPaidPaymentStatus(t.paymentStatus));
  const anyPartial = consolidatedTickets.some((t) => isPaidPaymentStatus(t.paymentStatus) || isPartialPaymentStatus(t.paymentStatus));
  const payLabel = allPaid ? 'Paid' : anyPartial ? 'Partially Paid' : 'Pending';

  const invoiceNo = isGroup
    ? `INV-GRP-${(ticket.pnr || ticket.id || '0000').slice(-6).toUpperCase()}-${paxCount}PAX`
    : `INV-TKT-${(ticket.pnr || ticket.id || '0000').slice(-6).toUpperCase()}`;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFillColor(0, 153, 255);
  doc.rect(0, 0, pageWidth, 26, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.text('SEAGULL GLOBAL TRAVEL & TOURISM', 12, 11);
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.text(`${companyProfile.negomboPhone || '+94 70 170 4613'} | ${companyProfile.dubaiPhone || '+971 52 263 6372'} | ${companyProfile.email || 'Info@seagullglobal.com'}`, 12, 18);
  doc.setFont('helvetica', 'bold');
  doc.text(`INVOICE # ${invoiceNo}`, pageWidth - 12, 11, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.text(`PNR: ${ticket.pnr || 'N/A'} | Route: ${ticket.departureLocation || 'CMB'} -> ${ticket.arrivalLocation || 'DXB'}`, pageWidth - 12, 18, { align: 'right' });

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(13);
  doc.setFont('helvetica', 'bold');
  doc.text(
    printAsGroupInvoice
      ? isGroup
        ? `GROUP FLIGHT INVOICE & RESERVATION (${paxCount} PAX)`
        : 'FLIGHT INVOICE & CONFIRMED RESERVATION'
      : 'CONFIRMED RESERVATION ITINERARY',
    12,
    34
  );

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text(`Bill To: ${ticket.customer || 'Direct Customer'}  |  Airline: ${ticket.airline || 'Emirates'} (${ticket.flightNo || 'N/A'})`, 12, 40);
  doc.text(`Fly Date: ${ticket.flyDate || 'N/A'}${ticket.returnDate && ticket.returnDate !== 'N/A' ? `  |  Return: ${ticket.returnDate}` : ''}`, 12, 45);

  doc.setFillColor(6, 78, 59);
  doc.roundedRect(12, 49, pageWidth - 24, 9, 1.5, 1.5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.text(
    `VERIFIED GROUP BILLING: ${travelers.length} OF ${paxCount} PASSENGERS INCLUDED IN ONE BILL`,
    15,
    54.8
  );
  if (printAsGroupInvoice && !hideRefundable) {
    doc.text(`TOTAL: ${cur} ${formatMoney(totalSelling)}`, pageWidth - 15, 54.8, { align: 'right' });
  }

  const headCols = printAsGroupInvoice && !hideRefundable
    ? [['#', 'Passenger Name', 'Ticket No', 'Passport No', 'Baggage / Cabin', 'Selling Price']]
    : [['#', 'Passenger Name', 'Ticket No', 'Passport No', 'Baggage / Cabin']];

  const bodyRows = travelers.map((t, idx) =>
    printAsGroupInvoice && !hideRefundable
      ? [String(idx + 1), t.name, t.ticketNo, t.passportNo, t.baggageCabin, `${cur} ${formatMoney(t.sellingPrice)}`]
      : [String(idx + 1), t.name, t.ticketNo, t.passportNo, t.baggageCabin]
  );

  const footRows = printAsGroupInvoice && !hideRefundable
    ? [[
        {
          content: `Total Amount for All ${paxCount} People (${travelers.length} Passengers):`,
          colSpan: 5,
          styles: { halign: 'right' as const, fontStyle: 'bold' as const },
        },
        {
          content: `${cur} ${formatMoney(totalSelling)}`,
          styles: { halign: 'right' as const, fontStyle: 'bold' as const },
        },
      ]]
    : undefined;

  autoTable(doc, {
    startY: 61,
    head: headCols,
    body: bodyRows,
    foot: footRows,
    theme: 'grid',
    styles: { fontSize: 7.5, cellPadding: 2, textColor: [30, 41, 59] },
    headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontStyle: 'bold' },
    footStyles: { fillColor: [15, 23, 42], textColor: [103, 232, 249], fontSize: 8.5, fontStyle: 'bold' },
    margin: { left: 12, right: 12, bottom: 18 },
    showHead: 'everyPage',
    showFoot: 'lastPage',
  });

  if (printAsGroupInvoice && !hideRefundable) {
    const finalY = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 120) + 6;
    const pageHeight = doc.internal.pageSize.getHeight();
    const summaryY = finalY + 24 > pageHeight ? (doc.addPage(), 16) : finalY;

    doc.setFillColor(239, 246, 255);
    doc.setDrawColor(147, 197, 253);
    doc.roundedRect(12, summaryY, pageWidth - 24, 16, 1.5, 1.5, 'FD');
    doc.setTextColor(15, 23, 42);
    doc.setFontSize(9);
    doc.setFont('helvetica', 'bold');
    doc.text(`Total Group Selling Price (${paxCount} Pax): ${cur} ${formatMoney(totalSelling)}`, 16, summaryY + 6.5);
    doc.text(`Payment Status: ${payLabel}`, 16, summaryY + 12.5);
    doc.text(`Balance Due: ${cur} ${formatMoney(Math.max(0, totalSelling - paidAmount))}`, pageWidth - 16, summaryY + 6.5, { align: 'right' });
  }

  const pageCount = doc.getNumberOfPages();
  const pageHeight = doc.internal.pageSize.getHeight();
  for (let p = 1; p <= pageCount; p++) {
    doc.setPage(p);
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Seagull Global Travel & Tourism • ${invoiceNo} • Page ${p} of ${pageCount}`,
      pageWidth / 2,
      pageHeight - 8,
      { align: 'center' }
    );
  }

  doc.save(`${invoiceNo}.pdf`);
}
