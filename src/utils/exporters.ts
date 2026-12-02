import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { ReportTypeId } from '../types/business';
import { formatNairobiDateTime, getNairobiTimestamp, getNairobiTodayDate } from './format';
import { formatKsh } from './money';
import type {
  CashFlowReport,
  ExpensesReport,
  InventoryReport,
  ProductProfitabilityReport,
  ProfitAndLossReport,
  SalesReport,
} from './reports';
import type { WeeklySummaryReport, WeeklySummaryShareOptions } from './weeklySummary';

export type AnyReportData =
  | { type: 'profit_loss'; report: ProfitAndLossReport }
  | { type: 'cash_flow'; report: CashFlowReport }
  | { type: 'sales'; report: SalesReport }
  | { type: 'expenses'; report: ExpensesReport }
  | { type: 'inventory'; report: InventoryReport }
  | { type: 'product_profitability'; report: ProductProfitabilityReport };

const REPORT_TITLES: Record<ReportTypeId, string> = {
  profit_loss: 'Profit and Loss Report',
  cash_flow: 'Cash Flow Report',
  sales: 'Sales Report',
  expenses: 'Expenses Report',
  inventory: 'Inventory Report',
  product_profitability: 'Product Profitability Report',
};

const REPORT_FILE_SLUGS: Record<ReportTypeId, string> = {
  profit_loss: 'profit-and-loss',
  cash_flow: 'cash-flow',
  sales: 'sales',
  expenses: 'expenses',
  inventory: 'inventory',
  product_profitability: 'product-profitability',
};

/**
 * Escapes text cells against spreadsheet formula injection while keeping valid negative numbers intact.
 */
export function escapeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '';
  }
  let text = String(value);
  const startsWithDangerousPrefix =
    /^[=+\t\r@]/.test(text) || /^-\s*[^0-9.]/.test(text) || text === '-';
  if (startsWithDangerousPrefix) {
    text = `'${text}`;
  }
  if (/[",\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

function rowsToCsv(rows: Array<Array<string | number | null | undefined>>): string {
  return rows.map((row) => row.map((cell) => escapeCsvCell(cell)).join(',')).join('\r\n');
}

export function buildReportCsv(data: AnyReportData, businessName: string): string {
  const generatedAt = formatNairobiDateTime(getNairobiTimestamp());
  const title = REPORT_TITLES[data.type];
  const header: Array<Array<string | number>> = [
    [businessName, title],
    ['Period', data.report.range.label],
    ['Generated (Africa/Nairobi)', generatedAt],
    ['Currency', 'KSh (whole integers)'],
    [],
  ];

  const rows: Array<Array<string | number | null | undefined>> = [...header];

  switch (data.type) {
    case 'profit_loss': {
      const r = data.report;
      rows.push(['Statement Line', 'Amount (KSh)']);
      rows.push(['Sales Revenue (Net of Discounts & Returns)', r.salesRevenue]);
      rows.push(['Less: Cost of Goods Sold (FIFO Net COGS)', -r.cogs]);
      rows.push(['Gross Profit', r.grossProfit]);
      rows.push(['Gross Margin (%)', `${r.grossMarginPct}%`]);
      rows.push(['Less: Operating Expenses', -r.operatingExpensesTotal]);
      rows.push(['Net Operating Profit', r.netOperatingProfit]);
      rows.push(['Plus: Other Income', r.otherIncomeTotal]);
      rows.push(['Less: Other Expenses', -r.otherExpensesTotal]);
      rows.push(['Less: Inventory Write-Offs (Damaged & Lost)', -r.inventoryWriteOffs]);
      rows.push(['Net Profit', r.netProfit]);

      if (r.operatingExpensesByCategory.length > 0) {
        rows.push([]);
        rows.push(['Operating Expenses by Category', 'Entries', 'Amount (KSh)']);
        for (const row of r.operatingExpensesByCategory) {
          rows.push([row.categoryName, row.count, row.amount]);
        }
      }
      if (r.otherIncomeByCategory.length > 0) {
        rows.push([]);
        rows.push(['Other Income by Category', 'Entries', 'Amount (KSh)']);
        for (const row of r.otherIncomeByCategory) {
          rows.push([row.categoryName, row.count, row.amount]);
        }
      }
      if (r.otherExpensesByCategory.length > 0) {
        rows.push([]);
        rows.push(['Other Expenses by Category', 'Entries', 'Amount (KSh)']);
        for (const row of r.otherExpensesByCategory) {
          rows.push([row.categoryName, row.count, row.amount]);
        }
      }
      break;
    }

    case 'cash_flow': {
      const r = data.report;
      rows.push(['Cash Flow Summary', 'Amount (KSh)']);
      rows.push(['Opening Cash Balance (Before Range)', r.openingCashBalance]);
      rows.push(['Customer Payments Received', r.customerPaymentsReceived]);
      rows.push(['Other Income Received', r.otherIncomeReceived]);
      rows.push(['Total Money Received', r.moneyReceived]);
      rows.push(['Operating Expenses Spent', -r.operatingExpensesSpent]);
      rows.push(['Other Expenses Spent', -r.otherExpensesSpent]);
      rows.push(['Supplier Payments Spent', -r.supplierPaymentsSpent]);
      rows.push(['Customer Cash Refunds Out', -r.customerCashRefundsOut]);
      rows.push(['Total Money Spent', -r.moneySpent]);
      rows.push(['Net Cash Flow in Period', r.netCashFlow]);
      rows.push(['Closing Cash Balance', r.closingCashBalance]);

      if (r.byMethod.length > 0) {
        rows.push([]);
        rows.push(['Payment Method', 'Money In (KSh)', 'Money Out (KSh)', 'Net (KSh)']);
        for (const m of r.byMethod) {
          rows.push([m.method, m.moneyIn, m.moneyOut, m.net]);
        }
      }

      if (r.events.length > 0) {
        rows.push([]);
        rows.push(['Date', 'Reference', 'Type', 'Description', 'Method', 'Direction', 'Amount (KSh)']);
        for (const ev of r.events) {
          rows.push([
            ev.date,
            ev.reference,
            ev.type,
            ev.description,
            ev.method,
            ev.direction === 'in' ? 'In' : 'Out',
            ev.direction === 'in' ? ev.amount : -ev.amount,
          ]);
        }
      }
      break;
    }

    case 'sales': {
      const r = data.report;
      rows.push(['Sales Overview', 'Value']);
      rows.push(['Active Sales Count', r.salesCount]);
      rows.push(['Net Units Sold', r.totalUnitsSold]);
      rows.push(['Net Sales Revenue (KSh)', r.netRevenue]);
      rows.push(['Net FIFO COGS (KSh)', r.netCogs]);
      rows.push(['Gross Profit (KSh)', r.grossProfit]);
      rows.push(['Gross Margin (%)', `${r.marginPct}%`]);
      rows.push(['Outstanding Customer Balances (KSh)', r.outstandingBalances]);

      rows.push([]);
      rows.push(['Daily Sales', 'Sales Count', 'Units', 'Revenue (KSh)', 'COGS (KSh)', 'Gross Profit (KSh)']);
      for (const d of r.daily) {
        rows.push([d.period, d.salesCount, d.units, d.revenue, d.cogs, d.grossProfit]);
      }

      rows.push([]);
      rows.push(['Weekly Sales (Mon Start)', 'Sales Count', 'Units', 'Revenue (KSh)', 'COGS (KSh)', 'Gross Profit (KSh)']);
      for (const w of r.weekly) {
        rows.push([w.period, w.salesCount, w.units, w.revenue, w.cogs, w.grossProfit]);
      }

      rows.push([]);
      rows.push(['Monthly Sales', 'Sales Count', 'Units', 'Revenue (KSh)', 'COGS (KSh)', 'Gross Profit (KSh)']);
      for (const m of r.monthly) {
        rows.push([m.period, m.salesCount, m.units, m.revenue, m.cogs, m.grossProfit]);
      }

      rows.push([]);
      rows.push(['By Product', 'SKU', 'Units Sold', 'Revenue (KSh)', 'COGS (KSh)', 'Gross Profit (KSh)', 'Margin (%)']);
      for (const p of r.byProduct) {
        rows.push([p.productName, p.sku, p.unitsSold, p.revenue, p.cogs, p.grossProfit, `${p.marginPct}%`]);
      }

      rows.push([]);
      rows.push(['By Payment Method', 'Sales Count', 'Revenue (KSh)', 'Gross Profit (KSh)', 'Outstanding (KSh)']);
      for (const pm of r.byPaymentMethod) {
        rows.push([pm.method, pm.salesCount, pm.revenue, pm.grossProfit, pm.outstanding]);
      }
      break;
    }

    case 'expenses': {
      const r = data.report;
      rows.push(['Expenses Summary', 'Amount (KSh)']);
      rows.push(['Operating Expenses', r.operatingExpensesTotal]);
      rows.push(['Other Expenses (Non-Operating)', r.otherExpensesTotal]);
      rows.push(['Total Money Out on Expenses', r.totalCashOut]);
      rows.push(['Other Income (Non-Operating)', r.otherIncomeTotal]);
      rows.push(['Active Entries in Period', r.activeCount]);

      rows.push([]);
      rows.push(['By Category', 'Kind', 'Entries', 'Amount (KSh)', 'Expense Share (%)']);
      for (const c of r.byCategory) {
        rows.push([
          c.categoryName,
          c.entryKind === 'operating_expense'
            ? 'Operating Expense'
            : c.entryKind === 'other_expense'
              ? 'Other Expense'
              : 'Other Income',
          c.count,
          c.amount,
          c.entryKind === 'other_income' ? '—' : `${c.sharePct}%`,
        ]);
      }

      rows.push([]);
      rows.push(['By Month', 'Operating Expenses (KSh)', 'Other Expenses (KSh)', 'Other Income (KSh)']);
      for (const m of r.byMonth) {
        rows.push([m.month, m.operatingExpenses, m.otherExpenses, m.otherIncome]);
      }

      rows.push([]);
      rows.push([
        'Largest Expenses (Top 20)',
        'Date',
        'Category',
        'Kind',
        'Description',
        'Method',
        'Recipient',
        'Amount (KSh)',
      ]);
      for (const e of r.largestExpenses) {
        rows.push([
          e.entryRef,
          e.date,
          e.categoryName,
          e.entryKind === 'operating_expense' ? 'Operating' : 'Other Expense',
          e.description,
          e.paymentMethod,
          e.recipient || '—',
          e.amount,
        ]);
      }
      break;
    }

    case 'inventory': {
      const r = data.report;
      rows.push(['Inventory Summary', 'Value']);
      rows.push(['Products Tracked', r.totalProducts]);
      rows.push(['Total Units in Stock', r.totalUnits]);
      rows.push(['Total Value at FIFO Cost (KSh)', r.totalCostValue]);
      rows.push(['Total Estimated Selling Value (KSh)', r.totalSellingValue]);
      rows.push(['Low-Stock Products', r.lowStockCount]);
      rows.push(['Out-of-Stock Products', r.outOfStockCount]);
      rows.push(['Slow-Moving Products', r.slowMovingCount]);

      rows.push([]);
      rows.push([
        'Product Reconciliation',
        'SKU',
        'Category',
        'Opening',
        'Purchased',
        'Returned (info)',
        'Net Sold',
        'Damaged/Lost',
        'Other Adj',
        'Current Stock',
        'Min Alert',
        'Status',
        'Cost Value (KSh)',
        'Selling Value (KSh)',
      ]);
      for (const item of r.items) {
        rows.push([
          item.productName,
          item.sku,
          item.category,
          item.openingQty,
          item.purchasedQty,
          item.returnedQty,
          item.netSoldQty,
          item.damagedLostQty,
          item.otherAdjustmentNetQty,
          item.currentStock,
          item.minStockAlert,
          item.status,
          item.costValue,
          item.sellingValue,
        ]);
      }

      rows.push([]);
      rows.push([
        'Period Stock Movement',
        'SKU',
        'Purchased In',
        'Returned In',
        'Sold Out',
        'Damaged/Lost Out',
        'Other Net',
        'Net Change',
      ]);
      for (const m of r.periodMovements) {
        rows.push([
          m.productName,
          m.sku,
          m.purchasedIn,
          m.returnedIn,
          m.soldOut,
          m.damagedLostOut,
          m.otherNet,
          m.netChange,
        ]);
      }

      if (r.slowMoving.length > 0) {
        rows.push([]);
        rows.push(['Slow-Moving Stock', 'SKU', 'Current Stock', 'Cost Value (KSh)', 'Units Sold (Period)', 'Last Sold Date']);
        for (const sm of r.slowMoving) {
          rows.push([
            sm.productName,
            sm.sku,
            sm.currentStock,
            sm.costValue,
            sm.unitsSoldInPeriod,
            sm.lastSoldDate ?? 'Never',
          ]);
        }
      }

      if (r.outOfStock.length > 0) {
        rows.push([]);
        rows.push(['Out-of-Stock Products', 'SKU', 'Supplier', 'Min Stock Alert', 'Last Purchase Date']);
        for (const oos of r.outOfStock) {
          rows.push([
            oos.productName,
            oos.sku,
            oos.supplier || '—',
            oos.minStockAlert,
            oos.lastPurchaseDate ?? 'Never',
          ]);
        }
      }
      break;
    }

    case 'product_profitability': {
      const r = data.report;
      rows.push(['Product Profitability Summary', 'Value']);
      rows.push(['Total Net Units Sold', r.totalUnitsSold]);
      rows.push(['Total Net Revenue (KSh)', r.totalRevenue]);
      rows.push(['Total Net COGS (KSh)', r.totalCogs]);
      rows.push(['Total Gross Profit (KSh)', r.totalGrossProfit]);
      rows.push(['Overall Margin (%)', `${r.overallMarginPct}%`]);

      rows.push([]);
      rows.push([
        'Product',
        'SKU',
        'Category',
        'Purchase Cost/Unit (KSh)',
        'Landed Cost/Unit (KSh)',
        'Selling Price/Unit (KSh)',
        'Units Sold',
        'Revenue (KSh)',
        'COGS (KSh)',
        'Gross Profit (KSh)',
        'Margin (%)',
      ]);
      for (const row of r.rows) {
        rows.push([
          row.productName,
          row.sku,
          row.category,
          row.purchaseCostPerUnit,
          row.landedCostPerUnit,
          row.sellingPricePerUnit,
          row.unitsSold,
          row.revenue,
          row.cogs,
          row.grossProfit,
          `${row.marginPct}%`,
        ]);
      }
      break;
    }
  }

  return rowsToCsv(rows);
}

export function exportReportCsv(data: AnyReportData, businessName: string): string {
  const csv = buildReportCsv(data, businessName);
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const filename = `${REPORT_FILE_SLUGS[data.type]}-${getNairobiTodayDate()}.csv`;
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return filename;
}

export function buildReportPdfDoc(data: AnyReportData, businessName: string): jsPDF {
  const isWide = data.type === 'inventory' || data.type === 'product_profitability';
  const doc = new jsPDF({
    orientation: isWide ? 'landscape' : 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const title = REPORT_TITLES[data.type];
  const generatedLabel = formatNairobiDateTime(getNairobiTimestamp());

  // Dark Navy Header Band
  doc.setFillColor(11, 21, 40); // #0B1528
  doc.rect(0, 0, pageWidth, 24, 'F');
  doc.setFillColor(5, 150, 105); // #059669
  doc.rect(0, 24, pageWidth, 1.5, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(title, 14, 11);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`${businessName} · Period: ${data.report.range.label}`, 14, 18);
  doc.text(`Generated: ${generatedLabel} (EAT)`, pageWidth - 14, 18, { align: 'right' });

  let cursorY = 32;

  const addSectionHeading = (label: string) => {
    const pageHeight = doc.internal.pageSize.getHeight();
    if (cursorY > pageHeight - 30) {
      doc.addPage();
      cursorY = 18;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(11, 21, 40);
    doc.text(label, 14, cursorY);
    cursorY += 3;
  };

  const runTable = (
    head: string[],
    body: Array<Array<string | number>>,
    numericCols: number[] = []
  ) => {
    const columnStyles: Record<number, { halign: 'right' }> = {};
    for (const idx of numericCols) {
      columnStyles[idx] = { halign: 'right' };
    }
    autoTable(doc, {
      startY: cursorY,
      head: [head],
      body,
      theme: 'grid',
      margin: { left: 14, right: 14 },
      styles: {
        fontSize: 8.5,
        cellPadding: 2.3,
        textColor: [30, 41, 59],
        lineColor: [226, 232, 240],
        lineWidth: 0.2,
      },
      headStyles: {
        fillColor: [11, 21, 40],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
      },
      alternateRowStyles: {
        fillColor: [248, 250, 252],
      },
      columnStyles,
    });
    const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY;
    cursorY = (finalY ?? cursorY + 20) + 8;
  };

  switch (data.type) {
    case 'profit_loss': {
      const r = data.report;
      addSectionHeading('Income Statement Summary (Whole KSh)');
      runTable(
        ['Line Item', 'Amount (KSh)'],
        [
          ['Sales Revenue (Net of Discounts & Returns)', formatKsh(r.salesRevenue)],
          ['Less: Cost of Goods Sold (FIFO COGS)', `-${formatKsh(r.cogs)}`],
          ['Gross Profit', formatKsh(r.grossProfit)],
          ['Gross Margin %', `${r.grossMarginPct}%`],
          ['Less: Operating Expenses', `-${formatKsh(r.operatingExpensesTotal)}`],
          ['Net Operating Profit', formatKsh(r.netOperatingProfit)],
          ['Plus: Other Income', formatKsh(r.otherIncomeTotal)],
          ['Less: Other Expenses', `-${formatKsh(r.otherExpensesTotal)}`],
          ['Less: Inventory Write-Offs (Damaged & Lost)', `-${formatKsh(r.inventoryWriteOffs)}`],
          ['Net Profit', formatKsh(r.netProfit)],
        ],
        [1]
      );

      if (r.operatingExpensesByCategory.length > 0) {
        addSectionHeading('Operating Expenses Breakdown');
        runTable(
          ['Category', 'Entries', 'Amount (KSh)'],
          r.operatingExpensesByCategory.map((c) => [c.categoryName, c.count, formatKsh(c.amount)]),
          [1, 2]
        );
      }

      if (r.otherIncomeByCategory.length > 0 || r.otherExpensesByCategory.length > 0) {
        addSectionHeading('Non-Operating Items');
        runTable(
          ['Type', 'Category', 'Entries', 'Amount (KSh)'],
          [
            ...r.otherIncomeByCategory.map((c) => [
              'Other Income',
              c.categoryName,
              c.count,
              formatKsh(c.amount),
            ]),
            ...r.otherExpensesByCategory.map((c) => [
              'Other Expense',
              c.categoryName,
              c.count,
              formatKsh(c.amount),
            ]),
          ],
          [2, 3]
        );
      }
      break;
    }

    case 'cash_flow': {
      const r = data.report;
      addSectionHeading('Cash Flow Statement (Whole KSh)');
      runTable(
        ['Cash Flow Component', 'Amount (KSh)'],
        [
          ['Opening Cash Balance (Prior to Period)', formatKsh(r.openingCashBalance)],
          ['Customer Payments Received', formatKsh(r.customerPaymentsReceived)],
          ['Other Income Received', formatKsh(r.otherIncomeReceived)],
          ['Total Money Received', formatKsh(r.moneyReceived)],
          ['Operating Expenses Paid', `-${formatKsh(r.operatingExpensesSpent)}`],
          ['Other Expenses Paid', `-${formatKsh(r.otherExpensesSpent)}`],
          ['Supplier Payments Paid', `-${formatKsh(r.supplierPaymentsSpent)}`],
          ['Customer Cash Refunds Out', `-${formatKsh(r.customerCashRefundsOut)}`],
          ['Total Money Spent', `-${formatKsh(r.moneySpent)}`],
          ['Net Cash Flow in Period', formatKsh(r.netCashFlow)],
          ['Closing Cash Balance', formatKsh(r.closingCashBalance)],
        ],
        [1]
      );

      if (r.byMethod.length > 0) {
        addSectionHeading('Cash Movement by Payment Method');
        runTable(
          ['Method', 'Money In', 'Money Out', 'Net'],
          r.byMethod.map((m) => [
            m.method,
            formatKsh(m.moneyIn),
            formatKsh(m.moneyOut),
            formatKsh(m.net),
          ]),
          [1, 2, 3]
        );
      }

      if (r.events.length > 0) {
        addSectionHeading(`Recent Cash Events (${Math.min(r.events.length, 40)} shown)`);
        runTable(
          ['Date', 'Ref', 'Type', 'Description', 'Method', 'Amount'],
          r.events.slice(0, 40).map((ev) => [
            ev.date,
            ev.reference,
            ev.type,
            ev.description,
            ev.method,
            ev.direction === 'in' ? `+${formatKsh(ev.amount)}` : `-${formatKsh(ev.amount)}`,
          ]),
          [5]
        );
      }
      break;
    }

    case 'sales': {
      const r = data.report;
      addSectionHeading('Sales Overview');
      runTable(
        ['Metric', 'Value'],
        [
          ['Active Sales Count', r.salesCount],
          ['Net Units Sold', r.totalUnitsSold],
          ['Net Sales Revenue', formatKsh(r.netRevenue)],
          ['Net FIFO COGS', formatKsh(r.netCogs)],
          ['Gross Profit', formatKsh(r.grossProfit)],
          ['Gross Margin %', `${r.marginPct}%`],
          ['Outstanding Balances', formatKsh(r.outstandingBalances)],
        ],
        [1]
      );

      if (r.byProduct.length > 0) {
        addSectionHeading('Sales by Product');
        runTable(
          ['Product', 'SKU', 'Units', 'Revenue', 'COGS', 'Gross Profit', 'Margin'],
          r.byProduct.map((p) => [
            p.productName,
            p.sku,
            p.unitsSold,
            formatKsh(p.revenue),
            formatKsh(p.cogs),
            formatKsh(p.grossProfit),
            `${p.marginPct}%`,
          ]),
          [2, 3, 4, 5, 6]
        );
      }

      if (r.byPaymentMethod.length > 0) {
        addSectionHeading('Sales by Payment Method');
        runTable(
          ['Payment Method', 'Sales', 'Revenue', 'Gross Profit', 'Outstanding'],
          r.byPaymentMethod.map((pm) => [
            pm.method,
            pm.salesCount,
            formatKsh(pm.revenue),
            formatKsh(pm.grossProfit),
            formatKsh(pm.outstanding),
          ]),
          [1, 2, 3, 4]
        );
      }

      if (r.monthly.length > 0) {
        addSectionHeading('Monthly Sales Summary');
        runTable(
          ['Month', 'Sales', 'Units', 'Revenue', 'COGS', 'Gross Profit'],
          r.monthly.map((m) => [
            m.period,
            m.salesCount,
            m.units,
            formatKsh(m.revenue),
            formatKsh(m.cogs),
            formatKsh(m.grossProfit),
          ]),
          [1, 2, 3, 4, 5]
        );
      }

      if (r.weekly.length > 0) {
        addSectionHeading('Weekly Sales Summary');
        runTable(
          ['Week (Mon Start)', 'Sales', 'Units', 'Revenue', 'COGS', 'Gross Profit'],
          r.weekly.slice(0, 20).map((w) => [
            w.period,
            w.salesCount,
            w.units,
            formatKsh(w.revenue),
            formatKsh(w.cogs),
            formatKsh(w.grossProfit),
          ]),
          [1, 2, 3, 4, 5]
        );
      }

      if (r.daily.length > 0) {
        addSectionHeading(`Daily Sales (${Math.min(r.daily.length, 31)} latest days)`);
        runTable(
          ['Date', 'Sales', 'Units', 'Revenue', 'COGS', 'Gross Profit'],
          r.daily.slice(0, 31).map((d) => [
            d.period,
            d.salesCount,
            d.units,
            formatKsh(d.revenue),
            formatKsh(d.cogs),
            formatKsh(d.grossProfit),
          ]),
          [1, 2, 3, 4, 5]
        );
      }
      break;
    }

    case 'expenses': {
      const r = data.report;
      addSectionHeading('Expenses Summary');
      runTable(
        ['Metric', 'Value'],
        [
          ['Operating Expenses Total', formatKsh(r.operatingExpensesTotal)],
          ['Other Expenses Total', formatKsh(r.otherExpensesTotal)],
          ['Total Expenses Out', formatKsh(r.totalCashOut)],
          ['Other Income Total', formatKsh(r.otherIncomeTotal)],
          ['Active Entries', r.activeCount],
        ],
        [1]
      );

      if (r.byCategory.length > 0) {
        addSectionHeading('By Category');
        runTable(
          ['Category', 'Kind', 'Entries', 'Amount', 'Share %'],
          r.byCategory.map((c) => [
            c.categoryName,
            c.entryKind === 'operating_expense'
              ? 'Operating'
              : c.entryKind === 'other_expense'
                ? 'Other Expense'
                : 'Other Income',
            c.count,
            formatKsh(c.amount),
            c.entryKind === 'other_income' ? '—' : `${c.sharePct}%`,
          ]),
          [2, 3, 4]
        );
      }

      if (r.byMonth.length > 0) {
        addSectionHeading('By Month');
        runTable(
          ['Month', 'Operating Expenses', 'Other Expenses', 'Other Income'],
          r.byMonth.map((m) => [
            m.month,
            formatKsh(m.operatingExpenses),
            formatKsh(m.otherExpenses),
            formatKsh(m.otherIncome),
          ]),
          [1, 2, 3]
        );
      }

      if (r.largestExpenses.length > 0) {
        addSectionHeading('Largest Expenses');
        runTable(
          ['Ref', 'Date', 'Category', 'Description', 'Method', 'Amount'],
          r.largestExpenses.map((e) => [
            e.entryRef,
            e.date,
            e.categoryName,
            e.description,
            e.paymentMethod,
            formatKsh(e.amount),
          ]),
          [5]
        );
      }
      break;
    }

    case 'inventory': {
      const r = data.report;
      addSectionHeading('Inventory Valuation & Health');
      runTable(
        ['Metric', 'Value'],
        [
          ['Products Tracked', r.totalProducts],
          ['Total Units in Stock', r.totalUnits],
          ['Inventory Value at Cost (FIFO)', formatKsh(r.totalCostValue)],
          ['Estimated Selling Value', formatKsh(r.totalSellingValue)],
          ['Low-Stock Items', r.lowStockCount],
          ['Out-of-Stock Items', r.outOfStockCount],
          ['Slow-Moving Items', r.slowMovingCount],
        ],
        [1]
      );

      if (r.items.length > 0) {
        addSectionHeading('Stock Quantities & Valuation');
        runTable(
          [
            'Product',
            'SKU',
            'Purchased',
            'Returned (info)',
            'Net Sold',
            'Dmg/Lost',
            'Other Adj',
            'Current',
            'Status',
            'Cost Value',
            'Sell Value',
          ],
          r.items.map((i) => [
            i.productName,
            i.sku,
            i.purchasedQty,
            i.returnedQty,
            i.netSoldQty,
            i.damagedLostQty,
            i.otherAdjustmentNetQty,
            i.currentStock,
            i.status,
            formatKsh(i.costValue),
            formatKsh(i.sellingValue),
          ]),
          [2, 3, 4, 5, 6, 7, 9, 10]
        );
      }

      if (r.slowMoving.length > 0) {
        addSectionHeading('Slow-Moving Stock');
        runTable(
          ['Product', 'SKU', 'On Hand', 'Cost Value', 'Sold in Period', 'Last Sold'],
          r.slowMoving.map((s) => [
            s.productName,
            s.sku,
            s.currentStock,
            formatKsh(s.costValue),
            s.unitsSoldInPeriod,
            s.lastSoldDate ?? 'Never',
          ]),
          [2, 3, 4]
        );
      }

      if (r.outOfStock.length > 0) {
        addSectionHeading('Out-of-Stock Items');
        runTable(
          ['Product', 'SKU', 'Supplier', 'Min Alert', 'Last Purchase'],
          r.outOfStock.map((o) => [
            o.productName,
            o.sku,
            o.supplier || '—',
            o.minStockAlert,
            o.lastPurchaseDate ?? 'Never',
          ]),
          [3]
        );
      }
      break;
    }

    case 'product_profitability': {
      const r = data.report;
      addSectionHeading('Product Profitability Summary');
      runTable(
        ['Metric', 'Value'],
        [
          ['Net Units Sold', r.totalUnitsSold],
          ['Net Revenue', formatKsh(r.totalRevenue)],
          ['Net FIFO COGS', formatKsh(r.totalCogs)],
          ['Gross Profit', formatKsh(r.totalGrossProfit)],
          ['Overall Margin %', `${r.overallMarginPct}%`],
        ],
        [1]
      );

      if (r.rows.length > 0) {
        addSectionHeading('Per-Product Breakdown');
        runTable(
          [
            'Product',
            'SKU',
            'Purchase/u',
            'Landed/u',
            'Sell Price/u',
            'Units Sold',
            'Revenue',
            'COGS',
            'Gross Profit',
            'Margin',
          ],
          r.rows.map((row) => [
            row.productName,
            row.sku,
            formatKsh(row.purchaseCostPerUnit),
            formatKsh(row.landedCostPerUnit),
            formatKsh(row.sellingPricePerUnit),
            row.unitsSold,
            formatKsh(row.revenue),
            formatKsh(row.cogs),
            formatKsh(row.grossProfit),
            `${row.marginPct}%`,
          ]),
          [2, 3, 4, 5, 6, 7, 8, 9]
        );
      }
      break;
    }
  }

  // Footer with page numbers
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i += 1) {
    doc.setPage(i);
    const pw = doc.internal.pageSize.getWidth();
    const ph = doc.internal.pageSize.getHeight();
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(`${businessName} · Offline Report`, 14, ph - 8);
    doc.text(`Page ${i} of ${pageCount}`, pw - 14, ph - 8, { align: 'right' });
  }

  return doc;
}

export function exportReportPdf(data: AnyReportData, businessName: string): string {
  const doc = buildReportPdfDoc(data, businessName);
  const filename = `${REPORT_FILE_SLUGS[data.type]}-${getNairobiTodayDate()}.pdf`;
  doc.save(filename);
  return filename;
}

export function buildWeeklySummaryPdfDoc(
  report: WeeklySummaryReport,
  businessName: string,
  options: WeeklySummaryShareOptions
): jsPDF {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const generatedLabel = formatNairobiDateTime(getNairobiTimestamp());

  // Dark Navy Header Band
  doc.setFillColor(11, 21, 40);
  doc.rect(0, 0, pageWidth, 26, 'F');
  doc.setFillColor(5, 150, 105);
  doc.rect(0, 26, pageWidth, 1.5, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('Weekly Business Summary', 14, 11);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`${businessName} · ${report.week.label}`, 14, 18);
  doc.text(`Generated: ${generatedLabel} (EAT)`, pageWidth - 14, 18, { align: 'right' });

  let cursorY = 34;

  const ensureSpace = (needed = 24) => {
    const pageHeight = doc.internal.pageSize.getHeight();
    if (cursorY > pageHeight - needed) {
      doc.addPage();
      cursorY = 18;
    }
  };

  const addSectionHeading = (label: string) => {
    ensureSpace(28);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(11, 21, 40);
    doc.text(label, 14, cursorY);
    cursorY += 3;
  };

  const runTable = (
    head: string[],
    body: Array<Array<string | number>>,
    numericCols: number[] = []
  ) => {
    const columnStyles: Record<number, { halign: 'right' }> = {};
    for (const idx of numericCols) {
      columnStyles[idx] = { halign: 'right' };
    }
    autoTable(doc, {
      startY: cursorY,
      head: [head],
      body,
      theme: 'grid',
      margin: { left: 14, right: 14 },
      styles: {
        fontSize: 8.5,
        cellPadding: 2.3,
        textColor: [30, 41, 59],
        lineColor: [226, 232, 240],
        lineWidth: 0.2,
      },
      headStyles: {
        fillColor: [11, 21, 40],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
      },
      alternateRowStyles: {
        fillColor: [248, 250, 252],
      },
      columnStyles,
    });
    const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY;
    cursorY = (finalY ?? cursorY + 20) + 8;
  };

  // Headline box
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(11, 21, 40);
  const headlineLines = doc.splitTextToSize(report.headline, pageWidth - 28);
  doc.text(headlineLines, 14, cursorY);
  cursorY += headlineLines.length * 5 + 3;

  if (report.week.isCurrentIncompleteWeek) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(180, 83, 9);
    doc.text('Note: Incomplete week (this week so far, Monday to today).', 14, cursorY);
    cursorY += 6;
  }

  if (options.includeKeyNumbers) {
    addSectionHeading('Key Numbers vs Previous Week');
    runTable(
      ['Metric', 'This Week', 'Previous Week', 'Change'],
      report.metrics.map((m) => [
        m.label,
        m.isCurrency ? formatKsh(m.currentValue) : m.currentValue.toLocaleString('en-KE'),
        m.notEnoughData
          ? 'Not enough data yet'
          : m.isCurrency
            ? formatKsh(m.previousValue)
            : m.previousValue.toLocaleString('en-KE'),
        m.notEnoughData
          ? 'Not enough data yet'
          : `${
              m.isCurrency
                ? `${m.deltaAmount >= 0 ? '+' : '-'}${formatKsh(Math.abs(m.deltaAmount))}`
                : `${m.deltaAmount >= 0 ? '+' : ''}${m.deltaAmount}`
            } (${m.pctChangeLabel})`,
      ]),
      [1, 2, 3]
    );
  }

  if (options.includeCashSummary) {
    addSectionHeading('Cash This Week (Separate from Profit)');
    runTable(
      ['Cash Item', 'Amount (KSh)'],
      [
        ['Money Received (Customer Payments + Other Income)', formatKsh(report.cash.moneyReceived)],
        ['Money Spent (Expenses, Suppliers, Refunds)', formatKsh(report.cash.moneySpent)],
        [
          'Net Cash Movement',
          `${report.cash.netCashMovement >= 0 ? '+' : '-'}${formatKsh(Math.abs(report.cash.netCashMovement))}`,
        ],
        ['Cash on Hand at End of Week', formatKsh(report.cash.cashOnHandAtEndOfWeek)],
      ],
      [1]
    );
  }

  if (options.includeProducts) {
    addSectionHeading('Product Highlights');
    runTable(
      ['Highlight', 'Product', 'Details'],
      [
        [
          'Best Product (Gross Profit)',
          report.bestProduct ? report.bestProduct.productName : 'No sales this week',
          report.bestProduct
            ? `${formatKsh(report.bestProduct.grossProfit)} gross profit · ${report.bestProduct.unitsSold} sold (${report.bestProduct.marginPct}% margin)`
            : '—',
        ],
        [
          'Slowest In-Stock Product',
          report.slowestProduct ? report.slowestProduct.productName : 'All stocked items sold',
          report.slowestProduct
            ? `${report.slowestProduct.currentStock} in stock · 0 sold this week`
            : '—',
        ],
      ]
    );
  }

  if (options.includeStockAndReinvest) {
    addSectionHeading('Stock Attention & Safe to Reinvest');
    runTable(
      ['Item', 'Value'],
      [
        ['Products Low or Out of Stock', report.stockAttention.length],
        ['Safe to Reinvest Now', formatKsh(report.safeToReinvest)],
      ],
      [1]
    );
  }

  if (options.includeMoneyOwedTotals) {
    addSectionHeading('Money Owed');
    const rows: Array<Array<string | number>> = [
      ['Total Owed by Customers', formatKsh(report.totalCustomerOwed)],
      ['Total Owed to Suppliers', formatKsh(report.totalSupplierOwed)],
    ];
    if (options.includePartyNames) {
      for (const c of report.customersWhoOwe.slice(0, 10)) {
        rows.push([`Customer: ${c.customerName} (${c.daysOutstanding}d)`, formatKsh(c.amount)]);
      }
      for (const s of report.suppliersOwed.slice(0, 10)) {
        rows.push([`Supplier: ${s.supplierName} (${s.daysOutstanding}d)`, formatKsh(s.amount)]);
      }
    }
    runTable(['Account', 'Balance (KSh)'], rows, [1]);
  }

  if (options.includeTodos && report.todos.length > 0) {
    addSectionHeading("Suggested Weekly To-Do List (Suggestions Only)");
    runTable(
      ['#', 'Suggested Action'],
      report.todos.map((t, idx) => [idx + 1, t.text])
    );
  }

  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i += 1) {
    doc.setPage(i);
    const pw = doc.internal.pageSize.getWidth();
    const ph = doc.internal.pageSize.getHeight();
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(`${businessName} · Offline Weekly Summary`, 14, ph - 8);
    doc.text(`Page ${i} of ${pageCount}`, pw - 14, ph - 8, { align: 'right' });
  }

  return doc;
}

export function exportWeeklySummaryPdf(
  report: WeeklySummaryReport,
  businessName: string,
  options: WeeklySummaryShareOptions
): string {
  const doc = buildWeeklySummaryPdfDoc(report, businessName, options);
  const filename = `weekly-summary-${report.week.weekStart}.pdf`;
  doc.save(filename);
  return filename;
}
