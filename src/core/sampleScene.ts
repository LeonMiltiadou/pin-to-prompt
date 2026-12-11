import { AnnotationItem, LoadedImage } from '../types/annotations';

export const SAMPLE_WIDTH = 1440;
export const SAMPLE_HEIGHT = 900;

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/**
 * Generates a realistic high-resolution SaaS web app dashboard screenshot
 * containing 3 obvious visual bugs (misaligned CTA, overlapping KPI pill,
 * typo + weak contrast banner) plus realistic sensitive fields for redaction.
 */
export function generateSampleScreenshot(): LoadedImage {
  const canvas = document.createElement('canvas');
  canvas.width = SAMPLE_WIDTH;
  canvas.height = SAMPLE_HEIGHT;
  const ctx = canvas.getContext('2d');

  if (!ctx) {
    return {
      src: '',
      width: SAMPLE_WIDTH,
      height: SAMPLE_HEIGHT,
      name: 'sample-pulsemetrics-billing.png',
      isSample: true,
    };
  }

  const fontSans =
    'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  const fontMono =
    '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';

  // App background
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(0, 0, SAMPLE_WIDTH, SAMPLE_HEIGHT);

  // Left sidebar
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(0, 0, 248, SAMPLE_HEIGHT);

  // Sidebar logo
  roundRect(ctx, 24, 24, 34, 34, 9);
  ctx.fillStyle = '#6366F1';
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 18px ${fontSans}`;
  ctx.fillText('P', 35, 47);

  ctx.fillStyle = '#F8FAFC';
  ctx.font = `700 17px ${fontSans}`;
  ctx.fillText('PulseMetrics', 70, 41);
  ctx.fillStyle = '#94A3B8';
  ctx.font = `500 12px ${fontSans}`;
  ctx.fillText('Acme Corp · Pro', 70, 57);

  // Sidebar navigation items
  const navItems = [
    { label: 'Overview', active: false },
    { label: 'Analytics', active: false },
    { label: 'Team & Seats', active: false },
    { label: 'Billing & Usage', active: true },
    { label: 'API Keys', active: false },
    { label: 'Audit Log', active: false },
    { label: 'Settings', active: false },
  ];

  navItems.forEach((item, idx) => {
    const y = 104 + idx * 44;
    if (item.active) {
      roundRect(ctx, 14, y - 6, 220, 36, 8);
      ctx.fillStyle = 'rgba(99, 102, 241, 0.22)';
      ctx.fill();
      ctx.fillStyle = '#818CF8';
      ctx.fillRect(14, y + 2, 3, 20);
    }
    ctx.fillStyle = item.active ? '#FFFFFF' : '#94A3B8';
    ctx.font = `${item.active ? 600 : 500} 14px ${fontSans}`;
    ctx.fillText(item.label, 34, y + 17);
  });

  // Sidebar footer user chip
  roundRect(ctx, 16, SAMPLE_HEIGHT - 84, 216, 62, 10);
  ctx.fillStyle = '#1E293B';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(42, SAMPLE_HEIGHT - 53, 15, 0, Math.PI * 2);
  ctx.fillStyle = '#38BDF8';
  ctx.fill();
  ctx.fillStyle = '#0F172A';
  ctx.font = `700 12px ${fontSans}`;
  ctx.fillText('SJ', 35, SAMPLE_HEIGHT - 49);
  ctx.fillStyle = '#F1F5F9';
  ctx.font = `600 13px ${fontSans}`;
  ctx.fillText('Sarah Jenkins', 68, SAMPLE_HEIGHT - 56);
  ctx.fillStyle = '#94A3B8';
  ctx.font = `400 11.5px ${fontSans}`;
  ctx.fillText('sarah@acme-corp.io', 68, SAMPLE_HEIGHT - 39);

  // Top Header Bar
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(248, 0, SAMPLE_WIDTH - 248, 76);
  ctx.fillStyle = '#E2E8F0';
  ctx.fillRect(248, 76, SAMPLE_WIDTH - 248, 1);

  ctx.fillStyle = '#0F172A';
  ctx.font = `700 22px ${fontSans}`;
  ctx.fillText('Billing & Usage', 288, 44);
  ctx.fillStyle = '#64748B';
  ctx.font = `400 13px ${fontSans}`;
  ctx.fillText('Workspace / Billing', 288, 63);

  // Status badge next to CTA
  roundRect(ctx, 1068, 25, 134, 28, 14);
  ctx.fillStyle = '#ECFDF5';
  ctx.fill();
  ctx.strokeStyle = '#A7F3D0';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#047857';
  ctx.font = `600 12.5px ${fontSans}`;
  ctx.fillText('● Plan Active', 1090, 43);

  // BUG #1: Misaligned / vertically offset & slightly clipped "Upgrade Plan" CTA button
  // Intentionally dropped too low (y=41) so it breaks header alignment and touches border!
  roundRect(ctx, 1218, 41, 174, 42, 8);
  ctx.fillStyle = '#4F46E5';
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `600 14px ${fontSans}`;
  ctx.fillText('Upgrade Plan →', 1246, 67);

  // Main Content Area
  const contentX = 288;
  const contentW = SAMPLE_WIDTH - 288 - 40; // 1112

  // 3 KPI Cards row
  const cardGap = 24;
  const cardW = Math.floor((contentW - cardGap * 2) / 3); // 354
  const cardY = 108;
  const cardH = 148;

  // Card 1: Current Spend (clean)
  roundRect(ctx, contentX, cardY, cardW, cardH, 12);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = '#64748B';
  ctx.font = `500 13px ${fontSans}`;
  ctx.fillText('Current Monthly Spend', contentX + 22, cardY + 34);
  ctx.fillStyle = '#0F172A';
  ctx.font = `700 34px ${fontSans}`;
  ctx.fillText('$2,480', contentX + 22, cardY + 86);
  ctx.fillStyle = '#64748B';
  ctx.font = `400 13px ${fontSans}`;
  ctx.fillText('Billing cycle resets Dec 31', contentX + 22, cardY + 122);

  // Card 2: Monthly Active Seats — BUG #2: overlapping/colliding badge & metric text!
  const card2X = contentX + cardW + cardGap;
  roundRect(ctx, card2X, cardY, cardW, cardH, 12);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = '#64748B';
  ctx.font = `500 13px ${fontSans}`;
  ctx.fillText('Monthly Active Seats', card2X + 22, cardY + 34);
  ctx.fillStyle = '#0F172A';
  ctx.font = `700 34px ${fontSans}`;
  ctx.fillText('428 / 500', card2X + 22, cardY + 86);

  // Intentionally overlapping green trend pill right on top of "/ 500"!
  roundRect(ctx, card2X + 148, cardY + 62, 106, 28, 14);
  ctx.fillStyle = 'rgba(220, 252, 231, 0.92)';
  ctx.fill();
  ctx.strokeStyle = '#86EFAC';
  ctx.stroke();
  ctx.fillStyle = '#15803D';
  ctx.font = `600 12.5px ${fontSans}`;
  ctx.fillText('+18.4% MoM', card2X + 160, cardY + 80);

  // Progress bar
  roundRect(ctx, card2X + 22, cardY + 114, cardW - 44, 8, 4);
  ctx.fillStyle = '#E2E8F0';
  ctx.fill();
  roundRect(ctx, card2X + 22, cardY + 114, Math.floor((cardW - 44) * 0.856), 8, 4);
  ctx.fillStyle = '#6366F1';
  ctx.fill();

  // Card 3: API Requests (clean)
  const card3X = card2X + cardW + cardGap;
  roundRect(ctx, card3X, cardY, cardW, cardH, 12);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = '#64748B';
  ctx.font = `500 13px ${fontSans}`;
  ctx.fillText('API Requests (30d)', card3X + 22, cardY + 34);
  ctx.fillStyle = '#0F172A';
  ctx.font = `700 34px ${fontSans}`;
  ctx.fillText('18.4M', card3X + 22, cardY + 86);
  ctx.fillStyle = '#64748B';
  ctx.font = `400 13px ${fontSans}`;
  ctx.fillText('99.98% avg uptime · 42ms p50', card3X + 22, cardY + 122);

  // Usage Chart & Billing Details Split Row
  const midY = 282;
  const chartW = 684;
  const chartH = 310;

  roundRect(ctx, contentX, midY, chartW, chartH, 12);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = '#E2E8F0';
  ctx.stroke();

  ctx.fillStyle = '#0F172A';
  ctx.font = `600 16px ${fontSans}`;
  ctx.fillText('Daily Compute Usage', contentX + 24, midY + 36);
  ctx.fillStyle = '#64748B';
  ctx.font = `400 12.5px ${fontSans}`;
  ctx.fillText('Last 14 days (thousands of events)', contentX + 24, midY + 56);

  // Gridlines & bars
  const bars = [42, 55, 49, 68, 72, 61, 84, 79, 92, 88, 95, 76, 89, 98];
  const plotX = contentX + 36;
  const plotY = midY + 88;
  const plotW = chartW - 64;
  const plotH = 178;

  for (let i = 0; i <= 3; i++) {
    const gy = plotY + (plotH / 3) * i;
    ctx.strokeStyle = '#F1F5F9';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(plotX, gy);
    ctx.lineTo(plotX + plotW, gy);
    ctx.stroke();
  }

  const barStep = plotW / bars.length;
  bars.forEach((val, idx) => {
    const bh = (val / 105) * plotH;
    const bx = plotX + idx * barStep + 8;
    const by = plotY + plotH - bh;
    roundRect(ctx, bx, by, barStep - 16, bh, 5);
    ctx.fillStyle = idx === bars.length - 1 ? '#4F46E5' : '#A5B4FC';
    ctx.fill();
  });

  // Right card: Account & API Credentials (contains realistic sensitive fields for Redact demo!)
  const credX = contentX + chartW + 24;
  const credW = contentW - chartW - 24;
  roundRect(ctx, credX, midY, credW, chartH, 12);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = '#E2E8F0';
  ctx.stroke();

  ctx.fillStyle = '#0F172A';
  ctx.font = `600 16px ${fontSans}`;
  ctx.fillText('Billing Contact & Keys', credX + 22, midY + 36);

  const fields = [
    { label: 'Billing Email', value: 'billing@acme-corp.io', mono: false },
    { label: 'Payment Method', value: 'Visa •••• 4242 (Exp 09/28)', mono: false },
    { label: 'Live Secret Key', value: 'sk_live_98a7c4e1f20b99d', mono: true },
    { label: 'Webhook Endpoint', value: 'https://api.acme-corp.io/hooks', mono: true },
  ];

  fields.forEach((f, idx) => {
    const fy = midY + 68 + idx * 58;
    ctx.fillStyle = '#64748B';
    ctx.font = `500 11.5px ${fontSans}`;
    ctx.fillText(f.label, credX + 22, fy);
    roundRect(ctx, credX + 22, fy + 8, credW - 44, 34, 6);
    ctx.fillStyle = '#F8FAFC';
    ctx.fill();
    ctx.strokeStyle = '#E2E8F0';
    ctx.stroke();
    ctx.fillStyle = '#1E293B';
    ctx.font = f.mono ? `500 12.5px ${fontMono}` : `500 13px ${fontSans}`;
    ctx.fillText(f.value, credX + 34, fy + 29);
  });

  // Invoices Table Preview
  const tableY = 618;
  const tableH = 148;
  roundRect(ctx, contentX, tableY, contentW, tableH, 12);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = '#E2E8F0';
  ctx.stroke();

  ctx.fillStyle = '#0F172A';
  ctx.font = `600 15px ${fontSans}`;
  ctx.fillText('Recent Invoices', contentX + 22, tableY + 34);

  const invoices = [
    { id: 'INV-2026-1104', date: 'Nov 01, 2026', amount: '$2,390.00', status: 'Paid' },
    { id: 'INV-2026-1001', date: 'Oct 01, 2026', amount: '$2,140.00', status: 'Paid' },
  ];

  invoices.forEach((inv, idx) => {
    const ry = tableY + 66 + idx * 42;
    ctx.fillStyle = '#F1F5F9';
    ctx.fillRect(contentX + 22, ry - 20, contentW - 44, 1);
    ctx.fillStyle = '#0F172A';
    ctx.font = `500 13px ${fontMono}`;
    ctx.fillText(inv.id, contentX + 22, ry + 4);
    ctx.fillStyle = '#64748B';
    ctx.font = `400 13px ${fontSans}`;
    ctx.fillText(inv.date, contentX + 240, ry + 4);
    ctx.fillStyle = '#0F172A';
    ctx.font = `600 13px ${fontSans}`;
    ctx.fillText(inv.amount, contentX + 460, ry + 4);

    roundRect(ctx, contentX + 620, ry - 13, 54, 24, 12);
    ctx.fillStyle = '#ECFDF5';
    ctx.fill();
    ctx.fillStyle = '#059669';
    ctx.font = `600 12px ${fontSans}`;
    ctx.fillText(inv.status, contentX + 634, ry + 3);

    ctx.fillStyle = '#4F46E5';
    ctx.font = `500 13px ${fontSans}`;
    ctx.fillText('Download PDF', contentX + contentW - 122, ry + 4);
  });

  // BUG #3: Footer Notice Banner with obvious typo ("You're next invoice") and washed-out low-contrast CTA!
  const bannerY = 790;
  roundRect(ctx, contentX, bannerY, contentW, 74, 12);
  ctx.fillStyle = '#EEF2FF';
  ctx.fill();
  ctx.strokeStyle = '#C7D2FE';
  ctx.stroke();

  ctx.fillStyle = '#312E81';
  ctx.font = `600 14.5px ${fontSans}`;
  ctx.fillText(
    "You're next invoice will be billed automatically on Jan 1, 2027.",
    contentX + 24,
    bannerY + 34,
  );
  ctx.fillStyle = '#6366F1';
  ctx.font = `400 13px ${fontSans}`;
  ctx.fillText(
    'Need a PO number or VAT ID added to company receipts?',
    contentX + 24,
    bannerY + 55,
  );

  // Deliberately washed-out / unreadable button contrast
  roundRect(ctx, contentX + contentW - 186, bannerY + 18, 162, 38, 8);
  ctx.fillStyle = '#E0E7FF';
  ctx.fill();
  ctx.fillStyle = '#A5B4FC';
  ctx.font = `600 13px ${fontSans}`;
  ctx.fillText('Edit Billing Details', contentX + contentW - 166, bannerY + 42);

  return {
    src: canvas.toDataURL('image/png'),
    width: SAMPLE_WIDTH,
    height: SAMPLE_HEIGHT,
    name: 'sample-pulsemetrics-billing.png',
    isSample: true,
  };
}

export function createSampleAnnotations(): AnnotationItem[] {
  return [
    {
      id: 'sample-arrow-1',
      kind: 'arrow',
      x: 1170 / SAMPLE_WIDTH,
      y: 120 / SAMPLE_HEIGHT,
      toX: 1244 / SAMPLE_WIDTH,
      toY: 74 / SAMPLE_HEIGHT,
      note: 'Vertically center the "Upgrade Plan" button inside the header bar so it aligns with "Plan Active" and stops clipping the bottom divider.',
      tags: ['Fix alignment'],
    },
    {
      id: 'sample-arrow-2',
      kind: 'arrow',
      x: 966 / SAMPLE_WIDTH,
      y: 138 / SAMPLE_HEIGHT,
      toX: 896 / SAMPLE_WIDTH,
      toY: 176 / SAMPLE_HEIGHT,
      note: 'The "+18.4% MoM" badge overlaps the "428 / 500" figure. Move it to the top-right corner of the card or add flex gap.',
      tags: ['Spacing', 'Bug'],
    },
    {
      id: 'sample-box-3',
      kind: 'box',
      x: 284 / SAMPLE_WIDTH,
      y: 786 / SAMPLE_HEIGHT,
      width: 1120 / SAMPLE_WIDTH,
      height: 82 / SAMPLE_HEIGHT,
      numbered: true,
      note: 'Fix typo "You\'re next invoice" -> "Your next invoice" and darken the "Edit Billing Details" button text for WCAG AA contrast.',
      tags: ['Change copy'],
    },
  ];
}
