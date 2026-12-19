import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

export type ExportFormat = 'csv' | 'xlsx' | 'pdf';

export interface ExportKpiSummary {
  label: string;
  value: string;
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const s = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function exportToCsv(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number | null | undefined>>,
) {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ];
  const blob = new Blob([`\uFEFF${lines.join('\n')}`], {
    type: 'text/csv;charset=utf-8;',
  });
  triggerDownload(blob, filename.endsWith('.csv') ? filename : `${filename}.csv`);
}

export function exportToExcel(
  filename: string,
  sheetName: string,
  headers: string[],
  rows: Array<Array<string | number | null | undefined>>,
) {
  const aoa = [headers, ...rows.map((r) => r.map((v) => (v === null || v === undefined ? '' : v)))];
  const ws = XLSX.utils.aoa_to_sheet(aoa);

  // Auto-size columns reasonably
  ws['!cols'] = headers.map((h, colIdx) => {
    let maxLen = h.length;
    for (const row of rows.slice(0, 200)) {
      const len = String(row[colIdx] ?? '').length;
      if (len > maxLen) maxLen = len;
    }
    return { wch: Math.min(Math.max(maxLen + 3, 12), 42) };
  });

  const wb = XLSX.utils.book_new();
  const safeSheet = sheetName.slice(0, 31);
  XLSX.utils.book_append_sheet(wb, ws, safeSheet);
  XLSX.writeFile(wb, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}

export function exportToPdf(
  filename: string,
  title: string,
  subtitle: string,
  kpis: ExportKpiSummary[],
  headers: string[],
  rows: Array<Array<string | number | null | undefined>>,
) {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'pt',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();

  // Branded header bar
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 58, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('DPE Food', 32, 26);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(186, 230, 253);
  doc.text(title, 32, 43);

  doc.setTextColor(203, 213, 225);
  doc.setFontSize(8.5);
  doc.text(
    `Dicetak: ${new Date().toLocaleString('id-ID')}`,
    pageWidth - 32,
    26,
    { align: 'right' },
  );
  doc.text(subtitle, pageWidth - 32, 43, { align: 'right' });

  let startY = 74;

  // Compact KPI summary strip
  if (kpis.length > 0) {
    const gap = 8;
    const cardW = (pageWidth - 64 - gap * (kpis.length - 1)) / kpis.length;
    kpis.forEach((k, idx) => {
      const x = 32 + idx * (cardW + gap);
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(226, 232, 240);
      doc.roundedRect(x, startY, cardW, 42, 4, 4, 'FD');
      doc.setTextColor(100, 116, 139);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.text(k.label, x + 8, startY + 15);
      doc.setTextColor(15, 23, 42);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.text(k.value, x + 8, startY + 32);
    });
    startY += 58;
  }

  autoTable(doc, {
    startY,
    head: [headers],
    body: rows.map((r) => r.map((v) => (v === null || v === undefined ? '' : String(v)))),
    styles: {
      fontSize: 7.5,
      cellPadding: 4.5,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.4,
    },
    headStyles: {
      fillColor: [14, 165, 233],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    margin: { left: 32, right: 32, bottom: 28 },
    didDrawPage: (hookData) => {
      doc.setFontSize(7.5);
      doc.setTextColor(148, 163, 184);
      doc.text(
        `DPE Food Operations Dashboard · Halaman ${hookData.pageNumber}`,
        pageWidth / 2,
        doc.internal.pageSize.getHeight() - 12,
        { align: 'center' },
      );
    },
  });

  doc.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
}

function inlineComputedSvgStyles(source: SVGElement, target: SVGElement) {
  const srcChildren = source.children;
  const tgtChildren = target.children;
  const styleProps = [
    'fill',
    'fill-opacity',
    'stroke',
    'stroke-opacity',
    'stroke-width',
    'stroke-dasharray',
    'font-family',
    'font-size',
    'font-weight',
    'text-anchor',
    'dominant-baseline',
  ];

  const computed = window.getComputedStyle(source);
  for (const prop of styleProps) {
    const val = computed.getPropertyValue(prop);
    if (val) {
      target.style.setProperty(prop, val);
    }
  }

  for (let i = 0; i < srcChildren.length; i++) {
    const sChild = srcChildren[i];
    const tChild = tgtChildren[i];
    if (sChild instanceof SVGElement && tChild instanceof SVGElement) {
      inlineComputedSvgStyles(sChild, tChild);
    }
  }
}

export async function downloadChartAsPng(
  containerEl: HTMLElement | null,
  title: string,
  filename: string,
  isDark: boolean,
): Promise<boolean> {
  if (!containerEl) return false;
  const svg = containerEl.querySelector('svg.recharts-surface') || containerEl.querySelector('svg');
  if (!svg || !(svg instanceof SVGSVGElement)) return false;

  const rect = svg.getBoundingClientRect();
  const width = Math.max(Math.round(rect.width), 320);
  const height = Math.max(Math.round(rect.height), 200);

  const cloned = svg.cloneNode(true) as SVGSVGElement;
  inlineComputedSvgStyles(svg, cloned);
  cloned.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  cloned.setAttribute('width', String(width));
  cloned.setAttribute('height', String(height));
  cloned.setAttribute('viewBox', svg.getAttribute('viewBox') || `0 0 ${width} ${height}`);

  // Also capture Recharts HTML legend items if present
  const legendItems = Array.from(containerEl.querySelectorAll('.recharts-legend-item')).map(
    (item) => {
      const text = item.querySelector('.recharts-legend-item-text')?.textContent?.trim() || '';
      const swatchEl = item.querySelector('path, rect, svg') as Element | null;
      let color = isDark ? '#94a3b8' : '#475569';
      if (swatchEl) {
        const st = window.getComputedStyle(swatchEl);
        const fill = swatchEl.getAttribute('fill') || st.fill;
        const stroke = swatchEl.getAttribute('stroke') || st.stroke;
        if (fill && fill !== 'none') color = fill;
        else if (stroke && stroke !== 'none') color = stroke;
      }
      return { text, color };
    },
  ).filter((item) => item.text.length > 0);

  const scale = 2;
  const padX = 24;
  const titleBarH = 48;
  const legendH = legendItems.length > 0 ? 34 : 16;
  const totalW = width + padX * 2;
  const totalH = titleBarH + height + legendH + 16;

  const svgMarkup = new XMLSerializer().serializeToString(cloned);
  const svgBlob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
  const svgUrl = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = (err) => reject(err);
      el.src = svgUrl;
    });

    const canvas = document.createElement('canvas');
    canvas.width = totalW * scale;
    canvas.height = totalH * scale;
    const ctx = canvas.getContext('2d');
    if (!ctx) return false;

    ctx.scale(scale, scale);

    // Background fill matching active theme
    ctx.fillStyle = isDark ? '#111827' : '#ffffff';
    ctx.fillRect(0, 0, totalW, totalH);

    // Header border
    ctx.strokeStyle = isDark ? '#243044' : '#e2e8f0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, titleBarH);
    ctx.lineTo(totalW, titleBarH);
    ctx.stroke();

    // Chart title
    ctx.fillStyle = isDark ? '#f1f5f9' : '#0f172a';
    ctx.font = 'bold 14px system-ui, -apple-system, sans-serif';
    ctx.fillText(title, padX, 24);

    // Subtle brand & timestamp
    ctx.fillStyle = isDark ? '#94a3b8' : '#64748b';
    ctx.font = '11px system-ui, -apple-system, sans-serif';
    ctx.fillText(`DPE Food · ${new Date().toLocaleDateString('id-ID')}`, padX, 39);

    // Draw chart SVG
    ctx.drawImage(img, padX, titleBarH + 8, width, height);

    // Draw legend strip
    if (legendItems.length > 0) {
      let lx = padX;
      const ly = titleBarH + height + 28;
      ctx.font = '11px system-ui, -apple-system, sans-serif';
      for (const item of legendItems) {
        const textW = ctx.measureText(item.text).width;
        if (lx + textW + 30 > totalW - padX) {
          lx = padX;
        }
        ctx.fillStyle = item.color;
        ctx.fillRect(lx, ly - 8, 10, 10);
        ctx.fillStyle = isDark ? '#cbd5e1' : '#334155';
        ctx.fillText(item.text, lx + 14, ly + 1);
        lx += textW + 30;
      }
    }

    const pngBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/png'),
    );
    if (!pngBlob) return false;

    const safeName = filename
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '');
    triggerDownload(pngBlob, `${safeName || 'dpe-food-chart'}.png`);
    return true;
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
}
