import {Resvg} from '@resvg/resvg-js';
import fs from 'fs';

const FONT_REGULAR = '/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf';
const FONT_BOLD = '/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf';

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const SIDEBAR_MODULES = [
  'Dashboard',
  'Products',
  'Categories',
  'Inventory',
  'Raw Materials',
  'Recipes',
  'Purchases',
  'Sales & POS',
  'Reports',
  'Alerts',
  'Roles',
  'Users',
  'Audit Logs',
  'Settings',
];

function appShellSvg(opts: {
  activeNav: string;
  pageTitle: string;
  pageSubtitle: string;
  topRightButtons?: Array<{label: string; primary?: boolean}>;
  expandCategories?: boolean;
  activeCatSub?: string;
  expandInventory?: boolean;
  activeInvSub?: string;
  expandRawMaterials?: boolean;
  activeRawSub?: string;
  bodySvg: string;
}): string {
  const {
    activeNav,
    pageTitle,
    pageSubtitle,
    topRightButtons = [{label: 'Export Report'}],
    expandCategories = false,
    activeCatSub = 'All Categories',
    expandInventory = false,
    activeInvSub = 'Stock Overview',
    expandRawMaterials = false,
    activeRawSub = 'Available Raw Material',
    bodySvg,
  } = opts;

  let navY = 90;
  const navRows: string[] = [];
  for (const label of SIDEBAR_MODULES) {
    const isAct = label === activeNav;
    navRows.push(`
      <rect x="12" y="${navY}" width="186" height="28" rx="8" fill="${
      isAct ? '#EBF5FF' : 'transparent'
    }" />
      <circle cx="26" cy="${navY + 14}" r="4" fill="${isAct ? '#0787F5' : '#000000'}" />
      <text x="38" y="${navY + 18}" font-size="11.5" font-weight="${
      isAct ? 'bold' : 'normal'
    }" fill="${isAct ? '#0787F5' : '#000000'}">${esc(label)}</text>
    `);
    if (label === 'Categories') {
      navRows.push(
        `<text x="182" y="${navY + 18}" font-size="10" fill="#000000">${
          expandCategories ? 'v' : '>'
        }</text>`
      );
    } else if (label === 'Inventory') {
      navRows.push(
        `<text x="182" y="${navY + 18}" font-size="10" fill="#000000">${
          expandInventory ? 'v' : '>'
        }</text>`
      );
    } else if (label === 'Raw Materials') {
      navRows.push(
        `<text x="182" y="${navY + 18}" font-size="10" fill="#000000">${
          expandRawMaterials ? 'v' : '>'
        }</text>`
      );
    }
    navY += 31;

    if (label === 'Categories' && expandCategories) {
      const subLabels = [
        'All Categories',
        'Product Category',
        'Raw Material Category',
      ];
      navRows.push(
        `<line x1="24" y1="${navY}" x2="24" y2="${navY + subLabels.length * 22 - 4}" stroke="#0787F5" stroke-width="1.5" opacity="0.5"/>`
      );
      for (const sub of subLabels) {
        const subAct = sub === activeCatSub;
        navRows.push(`
          <rect x="30" y="${navY}" width="166" height="20" rx="6" fill="${
          subAct ? '#EBF5FF' : 'transparent'
        }" />
          <text x="38" y="${navY + 14}" font-size="10" font-weight="${
          subAct ? 'bold' : 'normal'
        }" fill="${subAct ? '#0787F5' : '#000000'}">${esc(sub)}</text>
        `);
        navY += 22;
      }
    }

    if (label === 'Inventory' && expandInventory) {
      const subLabels = [
        'Stock Overview',
        'Stock Receive Queue',
        'Receive Stock',
        'Stock Transfer',
        'Stock Out / Adjustment',
      ];
      navRows.push(
        `<line x1="24" y1="${navY}" x2="24" y2="${navY + subLabels.length * 22 - 4}" stroke="#0787F5" stroke-width="1.5" opacity="0.5"/>`
      );
      for (const sub of subLabels) {
        const subAct = sub === activeInvSub;
        navRows.push(`
          <rect x="30" y="${navY}" width="166" height="20" rx="6" fill="${
          subAct ? '#EBF5FF' : 'transparent'
        }" />
          <text x="38" y="${navY + 14}" font-size="10" font-weight="${
          subAct ? 'bold' : 'normal'
        }" fill="${subAct ? '#0787F5' : '#000000'}">${esc(sub)}</text>
        `);
        navY += 22;
      }
    }

    if (label === 'Raw Materials' && expandRawMaterials) {
      const subLabels = [
        'Available Raw Material',
        'My Usage',
        'Requisition Queue',
      ];
      navRows.push(
        `<line x1="24" y1="${navY}" x2="24" y2="${navY + subLabels.length * 22 - 4}" stroke="#0787F5" stroke-width="1.5" opacity="0.5"/>`
      );
      for (const sub of subLabels) {
        const subAct = sub === activeRawSub;
        navRows.push(`
          <rect x="30" y="${navY}" width="166" height="20" rx="6" fill="${
          subAct ? '#EBF5FF' : 'transparent'
        }" />
          <text x="38" y="${navY + 14}" font-size="10" font-weight="${
          subAct ? 'bold' : 'normal'
        }" fill="${subAct ? '#0787F5' : '#000000'}">${esc(sub)}</text>
        `);
        navY += 22;
      }
    }
  }

  // Top-right action buttons inside page header
  let btnX = 1096;
  const headerBtns: string[] = [];
  for (let i = topRightButtons.length - 1; i >= 0; i--) {
    const b = topRightButtons[i];
    const w = Math.max(106, b.label.length * 7.2 + 28);
    btnX -= w;
    headerBtns.push(`
      <rect x="${btnX}" y="84" width="${w}" height="32" rx="9" fill="${
      b.primary ? '#0787F5' : '#ffffff'
    }" stroke="#0787F5" stroke-width="1.4" />
      <text x="${btnX + w / 2}" y="104" text-anchor="middle" font-size="11.5" font-weight="bold" fill="${
      b.primary ? '#ffffff' : '#000000'
    }">${esc(b.label)}</text>
    `);
    btnX -= 8;
  }

  return `
  <svg xmlns="http://www.w3.org/2000/svg" width="1120" height="630" viewBox="0 0 1120 630">
    <defs>
      <style>
        text { font-family: "Noto Sans", sans-serif; }
      </style>
    </defs>
    <!-- Canvas -->
    <rect x="0" y="0" width="1120" height="630" fill="#ffffff" stroke="#0787F5" stroke-width="2" rx="12" />

    <!-- Sidebar -->
    <rect x="1" y="1" width="210" height="628" fill="#ffffff" rx="11" />
    <line x1="211" y1="1" x2="211" y2="629" stroke="#0787F5" stroke-width="1.4" />
    <rect x="16" y="16" width="34" height="34" rx="8" fill="#0787F5" />
    <text x="33" y="38" text-anchor="middle" font-size="14" font-weight="bold" fill="#ffffff">GM</text>
    <text x="58" y="31" font-size="13" font-weight="bold" fill="#0787F5">Guansa Ma'ed</text>
    <text x="58" y="46" font-size="10" fill="#000000">Stock &amp; Recipe ERP</text>
    <line x1="1" y1="62" x2="211" y2="62" stroke="#0787F5" stroke-width="1" opacity="0.4" />

    ${navRows.join('\n')}

    <!-- Sidebar User Footer -->
    <rect x="12" y="576" width="186" height="42" rx="10" fill="#ffffff" stroke="#0787F5" stroke-width="1" />
    <rect x="20" y="584" width="26" height="26" rx="7" fill="#0787F5" />
    <text x="33" y="601" text-anchor="middle" font-size="10.5" font-weight="bold" fill="#ffffff">SA</text>
    <text x="54" y="596" font-size="11" font-weight="bold" fill="#000000">Abebe Kebede</text>
    <text x="54" y="610" font-size="9.5" fill="#000000">Super Admin · Bole HQ</text>

    <!-- Top Header -->
    <rect x="212" y="1" width="907" height="58" fill="#ffffff" rx="10" />
    <line x1="212" y1="59" x2="1119" y2="59" stroke="#0787F5" stroke-width="1.4" />
    <text x="232" y="35" font-size="11.5" font-weight="bold" fill="#000000">Guansa Ma'ed / ${esc(
      activeNav
    )}</text>

    <!-- Search Input -->
    <rect x="430" y="14" width="330" height="30" rx="8" fill="#ffffff" stroke="#0787F5" stroke-width="1.2" />
    <text x="444" y="33" font-size="11" fill="#475569">Search products, recipes, sales... (Ctrl+K)</text>

    <!-- Header Quick Pills -->
    <rect x="780" y="14" width="84" height="30" rx="8" fill="#ffffff" stroke="#0787F5" stroke-width="1.2" />
    <text x="822" y="33" text-anchor="middle" font-size="10.5" font-weight="bold" fill="#0787F5">User Guide</text>
    <rect x="872" y="14" width="32" height="30" rx="8" fill="#ffffff" stroke="#0787F5" stroke-width="1.2" />
    <text x="888" y="33" text-anchor="middle" font-size="11" font-weight="bold" fill="#000000">3</text>
    <rect x="912" y="14" width="32" height="30" rx="8" fill="#ffffff" stroke="#0787F5" stroke-width="1.2" />
    <text x="928" y="33" text-anchor="middle" font-size="10.5" font-weight="bold" fill="#000000">Theme</text>
    <rect x="952" y="14" width="146" height="30" rx="8" fill="#ffffff" stroke="#0787F5" stroke-width="1.2" />
    <text x="1025" y="33" text-anchor="middle" font-size="11" font-weight="bold" fill="#000000">Abebe K. (Admin)</text>

    <!-- Page Title & Subtitle -->
    <text x="232" y="96" font-size="20" font-weight="bold" fill="#0787F5">${esc(
      pageTitle
    )}</text>
    <text x="232" y="116" font-size="11.5" fill="#000000">${esc(pageSubtitle)}</text>
    ${headerBtns.join('\n')}

    <!-- Module Body -->
    ${bodySvg}
  </svg>
  `;
}

function tableSvg(opts: {
  x: number;
  y: number;
  w: number;
  cols: Array<{label: string; width: number; align?: 'left' | 'right'}>;
  rows: string[][];
  rowHeight?: number;
}): string {
  const {x, y, w, cols, rows, rowHeight = 36} = opts;
  const h = 38 + rows.length * rowHeight;
  const parts: string[] = [
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12" fill="#ffffff" stroke="#0787F5" stroke-width="1.4" />`,
    `<line x1="${x}" y1="${y + 38}" x2="${x + w}" y2="${y + 38}" stroke="#0787F5" stroke-width="1" opacity="0.45" />`,
  ];

  let cx = x + 14;
  for (const col of cols) {
    const tx = col.align === 'right' ? cx + col.width - 14 : cx;
    const anchor = col.align === 'right' ? 'end' : 'start';
    parts.push(
      `<text x="${tx}" y="${y + 23}" text-anchor="${anchor}" font-size="11" font-weight="bold" fill="#000000">${esc(
        col.label
      )}</text>`
    );
    cx += col.width;
  }

  rows.forEach((r, idx) => {
    const ry = y + 38 + idx * rowHeight;
    if (idx > 0) {
      parts.push(
        `<line x1="${x}" y1="${ry}" x2="${x + w}" y2="${ry}" stroke="#0787F5" stroke-width="0.7" opacity="0.25" />`
      );
    }
    let rx = x + 14;
    r.forEach((cell, cIdx) => {
      const col = cols[cIdx];
      const tx = col.align === 'right' ? rx + col.width - 14 : rx;
      const anchor = col.align === 'right' ? 'end' : 'start';
      let color = '#000000';
      let weight = cIdx === 0 ? 'bold' : 'normal';
      if (cell.includes('LOSS') || cell.includes('Out of Stock') || cell.includes('EXPIRED')) {
        color = '#DC2626';
        weight = 'bold';
      } else if (cell.includes('MORE') || cell.includes('Healthy') || cell.includes('ACTIVE') || cell.includes('APPROVED')) {
        color = '#059669';
        weight = 'bold';
      } else if (cell.includes('Low Stock') || cell.includes('PENDING')) {
        color = '#D97706';
        weight = 'bold';
      }
      parts.push(
        `<text x="${tx}" y="${ry + 23}" text-anchor="${anchor}" font-size="11" font-weight="${weight}" fill="${color}">${esc(
          cell
        )}</text>`
      );
      rx += col.width;
    });
  });

  return parts.join('\n');
}

function renderPng(svg: string): Buffer {
  const resvg = new Resvg(svg, {
    fitTo: {mode: 'width', value: 1120},
    font: {
      fontFiles: [FONT_REGULAR, FONT_BOLD],
      loadSystemFonts: false,
      defaultFontFamily: 'Noto Sans',
    },
  });
  return resvg.render().asPng();
}

export interface ScreenArtifact {
  key: string;
  caption: string;
  png: Buffer;
}

export function buildAllSampleScreenshots(): Record<string, ScreenArtifact> {
  const out: Record<string, ScreenArtifact> = {};
  const add = (key: string, caption: string, svg: string) => {
    out[key] = {key, caption, png: renderPng(svg)};
  };

  // 1. Login & Dual-Channel OTP Verification
  add(
    'login',
    "Figure 1: Guansa Ma'ed Sign-In & Dual-Channel OTP Verification (Email + Ethiopian SMS)",
    `<svg xmlns="http://www.w3.org/2000/svg" width="1120" height="630" viewBox="0 0 1120 630">
      <defs><style>text { font-family: "Noto Sans", sans-serif; }</style></defs>
      <rect x="0" y="0" width="1120" height="630" fill="#ffffff" stroke="#0787F5" stroke-width="2" rx="12" />

      <!-- Left Card: Sign In -->
      <rect x="70" y="55" width="460" height="520" rx="16" fill="#ffffff" stroke="#0787F5" stroke-width="1.8" />
      <rect x="268" y="85" width="64" height="52" rx="12" fill="#0787F5" />
      <text x="300" y="118" text-anchor="middle" font-size="22" font-weight="bold" fill="#ffffff">GM</text>
      <text x="300" y="166" text-anchor="middle" font-size="22" font-weight="bold" fill="#0787F5">Guansa Ma'ed</text>
      <text x="300" y="188" text-anchor="middle" font-size="12" fill="#000000">Enterprise Stock &amp; Recipe Management System</text>

      <text x="108" y="232" font-size="12" font-weight="bold" fill="#000000">Username or Email</text>
      <rect x="108" y="242" width="384" height="38" rx="9" fill="#ffffff" stroke="#0787F5" stroke-width="1.4" />
      <text x="122" y="266" font-size="12" fill="#000000">superadmin@guansamaed.com</text>

      <text x="108" y="306" font-size="12" font-weight="bold" fill="#000000">Password</text>
      <rect x="108" y="316" width="384" height="38" rx="9" fill="#ffffff" stroke="#0787F5" stroke-width="1.4" />
      <text x="122" y="340" font-size="12" fill="#000000">••••••••••••</text>

      <rect x="108" y="382" width="384" height="42" rx="10" fill="#0787F5" />
      <text x="300" y="408" text-anchor="middle" font-size="13.5" font-weight="bold" fill="#ffffff">Sign In to Workspace</text>

      <rect x="108" y="446" width="384" height="92" rx="10" fill="#F8FAFC" stroke="#0787F5" stroke-width="1" />
      <text x="124" y="468" font-size="11.5" font-weight="bold" fill="#0787F5">Security Enforcement Active</text>
      <text x="124" y="488" font-size="11" fill="#000000">• Account lockout after configurable failed login attempts</text>
      <text x="124" y="506" font-size="11" fill="#000000">• Mandatory First-Login password change if reset by Super Admin</text>
      <text x="124" y="524" font-size="11" fill="#000000">• Device &amp; Browser session recorded to Audit Trail</text>

      <!-- Right Card: OTP Verification Step -->
      <rect x="590" y="55" width="460" height="520" rx="16" fill="#ffffff" stroke="#0787F5" stroke-width="1.8" />
      <text x="820" y="106" text-anchor="middle" font-size="19" font-weight="bold" fill="#0787F5">Step 2: OTP Verification</text>
      <text x="820" y="128" text-anchor="middle" font-size="12" fill="#000000">6-digit code dispatched simultaneously to Email &amp; SMS</text>

      <rect x="628" y="152" width="384" height="74" rx="10" fill="#EBF5FF" stroke="#0787F5" stroke-width="1.2" />
      <text x="644" y="176" font-size="11.5" font-weight="bold" fill="#0787F5">Dual Delivery Channels (Never Displayed On Screen)</text>
      <text x="644" y="196" font-size="11" fill="#000000">Email: su***@guansamaed.com (SMTP Delivery)</text>
      <text x="644" y="214" font-size="11" fill="#000000">SMS: +251 911 *** 482 (Ethiopian Telecom Gateway)</text>

      <text x="628" y="256" font-size="12" font-weight="bold" fill="#000000">Enter 6-Digit Verification Code</text>
      <!-- 6 OTP Boxes -->
      <rect x="628" y="268" width="54" height="52" rx="10" fill="#ffffff" stroke="#0787F5" stroke-width="1.6" />
      <rect x="694" y="268" width="54" height="52" rx="10" fill="#ffffff" stroke="#0787F5" stroke-width="1.6" />
      <rect x="760" y="268" width="54" height="52" rx="10" fill="#ffffff" stroke="#0787F5" stroke-width="1.6" />
      <rect x="826" y="268" width="54" height="52" rx="10" fill="#ffffff" stroke="#0787F5" stroke-width="1.6" />
      <rect x="892" y="268" width="54" height="52" rx="10" fill="#ffffff" stroke="#0787F5" stroke-width="1.6" />
      <rect x="958" y="268" width="54" height="52" rx="10" fill="#ffffff" stroke="#0787F5" stroke-width="1.6" />
      <text x="655" y="302" text-anchor="middle" font-size="20" font-weight="bold" fill="#000000">4</text>
      <text x="721" y="302" text-anchor="middle" font-size="20" font-weight="bold" fill="#000000">8</text>
      <text x="787" y="302" text-anchor="middle" font-size="20" font-weight="bold" fill="#000000">2</text>
      <text x="853" y="302" text-anchor="middle" font-size="20" font-weight="bold" fill="#000000">9</text>
      <text x="919" y="302" text-anchor="middle" font-size="20" font-weight="bold" fill="#000000">1</text>
      <text x="985" y="302" text-anchor="middle" font-size="20" font-weight="bold" fill="#000000">7</text>

      <text x="820" y="348" text-anchor="middle" font-size="11.5" font-weight="bold" fill="#0787F5">Role OTP Expiry Window: 04:42 remaining (5 min configured)</text>

      <rect x="628" y="374" width="384" height="42" rx="10" fill="#0787F5" />
      <text x="820" y="400" text-anchor="middle" font-size="13.5" font-weight="bold" fill="#ffffff">Verify OTP &amp; Launch Dashboard</text>

      <rect x="628" y="430" width="186" height="36" rx="9" fill="#ffffff" stroke="#0787F5" stroke-width="1.3" />
      <text x="721" y="452" text-anchor="middle" font-size="11.5" font-weight="bold" fill="#000000">Resend OTP</text>
      <rect x="826" y="430" width="186" height="36" rx="9" fill="#ffffff" stroke="#0787F5" stroke-width="1.3" />
      <text x="919" y="452" text-anchor="middle" font-size="11.5" font-weight="bold" fill="#000000">Back to Login</text>
    </svg>`
  );

  // 2. Dashboard
  add(
    'dashboard',
    'Figure 2: Enterprise Dashboard — Branch Filter Dropdown, All Dashboards vs. Role-Related View',
    appShellSvg({
      activeNav: 'Dashboard',
      pageTitle: 'Executive Operations Dashboard (All Dashboards)',
      pageSubtitle: "Branch-scoped metrics · Dynamic Branch Filter (All Branches / Head Office / Stores) & Period Tabs",
      topRightButtons: [
        {label: 'Branch: All Branches v'},
        {label: 'Daily | Weekly | Monthly'},
      ],
      bodySvg: `
        <!-- 4 KPI Cards -->
        <rect x="232" y="138" width="206" height="92" rx="12" fill="#ffffff" stroke="#0787F5" stroke-width="1.4" />
        <text x="248" y="162" font-size="11" font-weight="bold" fill="#000000">Total Stock Value</text>
        <text x="248" y="194" font-size="20" font-weight="bold" fill="#0787F5">482,650 ETB</text>
        <text x="248" y="216" font-size="10.5" fill="#000000">42 Active SKUs across 3 branches</text>

        <rect x="452" y="138" width="206" height="92" rx="12" fill="#ffffff" stroke="#0787F5" stroke-width="1.4" />
        <text x="468" y="162" font-size="11" font-weight="bold" fill="#000000">Sales Revenue (Monthly)</text>
        <text x="468" y="194" font-size="20" font-weight="bold" fill="#0787F5">198,400 ETB</text>
        <text x="468" y="216" font-size="10.5" fill="#059669">+14.2% vs prior period</text>

        <rect x="672" y="138" width="206" height="92" rx="12" fill="#ffffff" stroke="#0787F5" stroke-width="1.4" />
        <text x="688" y="162" font-size="11" font-weight="bold" fill="#000000">Gross Margin</text>
        <text x="688" y="194" font-size="20" font-weight="bold" fill="#0787F5">64,120 ETB</text>
        <text x="688" y="216" font-size="10.5" fill="#000000">32.3% net recipe margin</text>

        <rect x="892" y="138" width="206" height="92" rx="12" fill="#ffffff" stroke="#0787F5" stroke-width="1.4" />
        <text x="908" y="162" font-size="11" font-weight="bold" fill="#000000">Unread Alerts</text>
        <text x="908" y="194" font-size="20" font-weight="bold" fill="#DC2626">4 Alerts</text>
        <text x="908" y="216" font-size="10.5" fill="#000000">2 Low Stock · 2 Near Expiry</text>

        <!-- Chart Card -->
        <rect x="232" y="246" width="540" height="220" rx="12" fill="#ffffff" stroke="#0787F5" stroke-width="1.4" />
        <text x="250" y="272" font-size="13.5" font-weight="bold" fill="#0787F5">Sales Revenue vs. Raw Material COGS</text>
        <line x1="268" y1="432" x2="744" y2="432" stroke="#0787F5" stroke-width="1" />
        <rect x="292" y="340" width="28" height="92" rx="4" fill="#0787F5" />
        <rect x="324" y="382" width="28" height="50" rx="4" fill="#93C5FD" />
        <rect x="380" y="316" width="28" height="116" rx="4" fill="#0787F5" />
        <rect x="412" y="370" width="28" height="62" rx="4" fill="#93C5FD" />
        <rect x="468" y="300" width="28" height="132" rx="4" fill="#0787F5" />
        <rect x="500" y="362" width="28" height="70" rx="4" fill="#93C5FD" />
        <rect x="556" y="330" width="28" height="102" rx="4" fill="#0787F5" />
        <rect x="588" y="380" width="28" height="52" rx="4" fill="#93C5FD" />
        <rect x="644" y="294" width="28" height="138" rx="4" fill="#0787F5" />
        <rect x="676" y="355" width="28" height="77" rx="4" fill="#93C5FD" />
        <text x="320" y="450" font-size="10.5" fill="#000000">Mon</text>
        <text x="408" y="450" font-size="10.5" fill="#000000">Tue</text>
        <text x="496" y="450" font-size="10.5" fill="#000000">Wed</text>
        <text x="584" y="450" font-size="10.5" fill="#000000">Thu</text>
        <text x="672" y="450" font-size="10.5" fill="#000000">Fri</text>

        <!-- Low-Stock Watchlist -->
        <rect x="788" y="246" width="310" height="220" rx="12" fill="#ffffff" stroke="#0787F5" stroke-width="1.4" />
        <text x="806" y="272" font-size="13.5" font-weight="bold" fill="#0787F5">Low-Stock Watchlist</text>
        <text x="806" y="304" font-size="11.5" font-weight="bold" fill="#000000">Refined Sugar (RAW)</text>
        <text x="1080" y="304" text-anchor="end" font-size="11.5" font-weight="bold" fill="#D97706">9.0 kg left</text>
        <line x1="806" y1="316" x2="1080" y2="316" stroke="#0787F5" stroke-width="0.6" opacity="0.3" />
        <text x="806" y="340" font-size="11.5" font-weight="bold" fill="#000000">Ethiopian Yirgacheffe Beans</text>
        <text x="1080" y="340" text-anchor="end" font-size="11.5" font-weight="bold" fill="#D97706">4.5 kg left</text>
        <line x1="806" y1="352" x2="1080" y2="352" stroke="#0787F5" stroke-width="0.6" opacity="0.3" />
        <text x="806" y="376" font-size="11.5" font-weight="bold" fill="#000000">Fresh Whole Milk</text>
        <text x="1080" y="376" text-anchor="end" font-size="11.5" font-weight="bold" fill="#DC2626">0.0 L (Out)</text>

        <!-- Allocation Variance & Balances Pie Chart Only (Before Top Selling Products) -->
        <rect x="232" y="482" width="866" height="128" rx="12" fill="#ffffff" stroke="#0787F5" stroke-width="1.4" />
        <text x="250" y="505" font-size="13" font-weight="bold" fill="#0787F5">Allocation Variance &amp; Balances (Pie Chart Only — Click Slice to Open Paginated Variance Report)</text>
        <!-- Pie Chart -->
        <circle cx="310" cy="560" r="42" fill="#0787F5" stroke="#ffffff" stroke-width="1.8" />
        <path d="M 310 560 L 310 518 A 42 42 0 0 1 346 582 Z" fill="#EF4444" stroke="#ffffff" stroke-width="1.8" />
        <path d="M 310 560 L 346 582 A 42 42 0 0 1 294 599 Z" fill="#159E37" stroke="#ffffff" stroke-width="1.8" />
        <!-- Right-Side Vertical Legend -->
        <rect x="392" y="520" width="210" height="22" rx="6" fill="#FEF2F2" stroke="#EF4444" stroke-width="1" />
        <rect x="400" y="526" width="10" height="10" fill="#EF4444" />
        <text x="418" y="535" font-size="10.5" font-weight="bold" fill="#DC2626">Loss: 2 (-213.4 ETB) · 40%</text>

        <rect x="614" y="520" width="228" height="22" rx="6" fill="#EBF5FF" stroke="#0787F5" stroke-width="1" />
        <rect x="622" y="526" width="10" height="10" fill="#0787F5" />
        <text x="640" y="535" font-size="10.5" font-weight="bold" fill="#0787F5">Normal: 3 (1 Settled · 2 Active) · 60%</text>

        <rect x="854" y="520" width="218" height="22" rx="6" fill="#ECFDF5" stroke="#159E37" stroke-width="1" />
        <rect x="862" y="526" width="10" height="10" fill="#159E37" />
        <text x="880" y="535" font-size="10.5" font-weight="bold" fill="#159E37">More: 0 (+0 ETB) · 0%</text>

        <text x="392" y="566" font-size="11" fill="#000000">• Scales cleanly for 100s or 1,000s of salesperson allocations without cluttering the Dashboard.</text>
        <text x="392" y="586" font-size="11" fill="#000000">• Click Loss (Red), Normal (#0787F5), or More (#159E37) to jump straight to Reports -&gt; Allocation Variance.</text>
      `,
    })
  );

  // 3. Products
  add(
    'products',
    'Figure 3: Product Catalog & Barcode Registry — Recipe Menu Items & Direct-Sale Goods (From Available Raw Materials)',
    appShellSvg({
      activeNav: 'Products',
      pageTitle: 'Product Catalog & Barcode Registry',
      pageSubtitle: 'Recipe-prepared & direct-sale products only (raw materials excluded) · Auto-inherited cost',
      topRightButtons: [
        {label: '+ Add Product', primary: true},
        {label: 'Import Excel'},
        {label: 'Export Report'},
      ],
      bodySvg: `
        <!-- Filter Toolbar -->
        <rect x="232" y="136" width="236" height="34" rx="9" fill="#ffffff" stroke="#0787F5" stroke-width="1.2" />
        <text x="244" y="157" font-size="11" fill="#475569">Search name, SKU, barcode...</text>
        <rect x="476" y="136" width="144" height="34" rx="9" fill="#ffffff" stroke="#0787F5" stroke-width="1.2" />
        <text x="488" y="157" font-size="11" fill="#000000">Product Categories v</text>
        <rect x="628" y="136" width="144" height="34" rx="9" fill="#ffffff" stroke="#0787F5" stroke-width="1.2" />
        <text x="640" y="157" font-size="11" fill="#000000">All Branches v</text>
        <rect x="780" y="136" width="136" height="34" rx="9" fill="#ffffff" stroke="#0787F5" stroke-width="1.2" />
        <text x="792" y="157" font-size="11" fill="#000000">All Stock v</text>
        <text x="1098" y="178" text-anchor="end" font-size="10.5" font-weight="bold" fill="#000000">Showing 1-5 of 14 · Page Size: 10 v</text>

        ${tableSvg({
          x: 232,
          y: 184,
          w: 866,
          cols: [
            {label: 'Product Name', width: 205},
            {label: 'Category', width: 120},
            {label: 'Sale Mode', width: 135},
            {label: 'Stock Qty', width: 105, align: 'right'},
            {label: 'Cost / Price (ETB)', width: 156, align: 'right'},
            {label: 'Actions', width: 145, align: 'right'},
          ],
          rows: [
            ['Packed Water 500ml', 'Soft Drink', 'Direct POS Sale', '140 Bottle', '18 / 30 ETB', 'Label · Edit · Del'],
            ['Cup of Tea', 'Food', 'Recipe Menu Item', '24 Cup', '12 / 35 ETB', 'Label · Edit · Del'],
            ['Spiced Coffee', 'Cold Drink', 'Recipe Menu Item', '18 Cup', '18 / 50 ETB', 'Label · Edit · Del'],
            ['Margherita Pizza', 'Pizza', 'Recipe Menu Item', '12 Slice', '95 / 260 ETB', 'Label · Edit · Del'],
            ['Classic Beef Burger', 'Burger', 'Recipe Menu Item', '15 Pcs', '130 / 340 ETB', 'Label · Edit · Del'],
          ],
        })}

        <!-- Printable Barcode Preview & Register Rules -->
        <rect x="232" y="420" width="866" height="186" rx="12" fill="#ffffff" stroke="#0787F5" stroke-width="1.4" />
        <text x="252" y="446" font-size="13.5" font-weight="bold" fill="#0787F5">Direct POS Products (From Available Raw Materials) &amp; Printable Barcode / QR Labels</text>
        <rect x="252" y="462" width="330" height="126" rx="10" fill="#ffffff" stroke="#0787F5" stroke-width="1.2" />
        <text x="268" y="486" font-size="12.5" font-weight="bold" fill="#000000">Packed Water 500ml — RET-WAT-005</text>
        <rect x="268" y="498" width="150" height="46" fill="#ffffff" stroke="#000000" stroke-width="1" />
        <text x="343" y="526" text-anchor="middle" font-size="11" font-weight="bold" fill="#000000">||| || |||| || |||</text>
        <text x="343" y="566" text-anchor="middle" font-size="10" fill="#000000">890100200305</text>
        <rect x="444" y="494" width="66" height="66" fill="#ffffff" stroke="#0787F5" stroke-width="1.2" />
        <text x="477" y="531" text-anchor="middle" font-size="10" font-weight="bold" fill="#000000">QR</text>

        <text x="602" y="484" font-size="12" font-weight="bold" fill="#0787F5">Catalog &amp; Special Case Rules (+ Add Product):</text>
        <text x="602" y="505" font-size="10.4" fill="#000000">1. Raw Materials Excluded: Catalog shows prepared &amp; direct products only.</text>
        <text x="602" y="525" font-size="10.4" fill="#000000">2. Select From Available Raw Materials: Auto-inherits unit &amp; Cost Price.</text>
        <text x="602" y="545" font-size="10.4" fill="#000000">3. Direct POS Sale (No Recipe Needed, e.g. Packed Water): Sellable after</text>
        <text x="614" y="561" font-size="10.4" fill="#000000">Inventory receives stock (Opening Qty = 0 waits for Receive Stock).</text>
        <text x="602" y="581" font-size="10.4" fill="#000000">4. Track Batch &amp; Expiry + Finished / Menu Item checkboxes supported.</text>
      `,
    })
  );

  // 4. Categories
  add(
    'categories',
    'Figure 4: Categories Management — Sidebar Dropdown (All / Product / Raw Material) & Top-Right Action Order',
    appShellSvg({
      activeNav: 'Categories',
      expandCategories: true,
      activeCatSub: 'All Categories',
      pageTitle: 'Category Management',
      pageSubtitle: 'Sidebar dropdown for Product Categories & Raw Material Categories · Swapped top-right buttons',
      topRightButtons: [
        {label: '+ Add Category', primary: true},
        {label: 'Export Report'},
      ],
      bodySvg: `
        <rect x="232" y="136" width="320" height="34" rx="9" fill="#ffffff" stroke="#0787F5" stroke-width="1.2" />
        <text x="246" y="157" font-size="11" fill="#475569">Search categories by name or description...</text>
        <rect x="564" y="136" width="180" height="34" rx="9" fill="#ffffff" stroke="#0787F5" stroke-width="1.2" />
        <text x="578" y="157" font-size="11" fill="#000000">All Category Types v</text>

        ${tableSvg({
          x: 232,
          y: 186,
          w: 866,
          cols: [
            {label: 'Category Name', width: 180},
            {label: 'Category Type', width: 145},
            {label: 'Description', width: 275},
            {label: 'Items Linked', width: 110, align: 'right'},
            {label: 'Actions', width: 156, align: 'right'},
          ],
          rows: [
            ['Food', 'PRODUCT', 'Prepared meals, kitchen dishes & hot plates', '6 Products', 'Edit · Delete'],
            ['Soft Drink', 'PRODUCT', 'Packaged soft drinks & bottled water', '4 Products', 'Edit · Delete'],
            ['Pizza / Burger', 'PRODUCT', 'Prepared wood-fired pizza & gourmet burgers', '5 Products', 'Edit · Delete'],
            ['Dry & Sweeteners', 'RAW_MATERIAL', 'Refined sugar, flour & baking dry goods', '7 Materials', 'Edit · Delete'],
            ['Vegetables & Meat', 'RAW_MATERIAL', 'Fresh produce, meats & kitchen ingredients', '9 Materials', 'Edit · Delete'],
          ],
        })}

        <rect x="232" y="438" width="866" height="162" rx="12" fill="#ffffff" stroke="#0787F5" stroke-width="1.4" />
        <text x="252" y="466" font-size="13.5" font-weight="bold" fill="#0787F5">Sidebar Categories Dropdown &amp; Top-Right Action Layout</text>
        <text x="252" y="492" font-size="11.2" fill="#000000">• Sidebar Dropdown: Expand Categories in the left sidebar for All Categories, Product Category &amp; Raw Material Category.</text>
        <text x="252" y="514" font-size="11.2" fill="#000000">• Swapped Top-Right Buttons: "+ Add Category" appears first on the left of "Export Report" (PDF / Excel / CSV / Print).</text>
        <text x="252" y="536" font-size="11.2" fill="#000000">• Type-Matched Hierarchy: Parent Category dropdown automatically filters to match the selected Category Type.</text>
        <text x="252" y="558" font-size="11.2" fill="#000000">• Confirm Delete &amp; Audit: Archives unused categories safely via Confirm Delete and logs transitions in Audit Logs.</text>
      `,
    })
  );

  // 5. Inventory (Raw Materials Only + Category Column + Available-Stock Transfers)
  add(
    'inventory',
    'Figure 5: Raw Materials Inventory, Category Display & Branch Transfers — Sidebar Action Dropdown & Export',
    appShellSvg({
      activeNav: 'Inventory',
      expandInventory: true,
      activeInvSub: 'Stock Overview',
      pageTitle: 'Raw Materials Inventory, Batches & Branch Transfers',
      pageSubtitle: 'Raw Materials Stock Valuation: 482,650 ETB cost · Recipe-created items live in Products',
      topRightButtons: [{label: 'Export Report'}],
      bodySvg: `
        <!-- Sub-navigation Tabs + Branch Filter -->
        <rect x="232" y="136" width="668" height="36" rx="10" fill="#ffffff" stroke="#0787F5" stroke-width="1.2" />
        <rect x="237" y="140" width="118" height="28" rx="7" fill="#0787F5" />
        <text x="296" y="158" text-anchor="middle" font-size="11" font-weight="bold" fill="#ffffff">Current Stock</text>
        <text x="415" y="158" text-anchor="middle" font-size="11" fill="#000000">Batches &amp; Expiry</text>
        <text x="538" y="158" text-anchor="middle" font-size="11" fill="#000000">Movement History</text>
        <text x="664" y="158" text-anchor="middle" font-size="11" fill="#000000">Branch Transfers</text>
        <text x="802" y="158" text-anchor="middle" font-size="11" fill="#000000">Stock Health Reports</text>

        <rect x="912" y="136" width="186" height="36" rx="10" fill="#ffffff" stroke="#0787F5" stroke-width="1.2" />
        <text x="926" y="158" font-size="11" fill="#000000">All Branches Combined</text>

        ${tableSvg({
          x: 232,
          y: 186,
          w: 866,
          cols: [
            {label: 'Raw Material', width: 175},
            {label: 'Category', width: 135},
            {label: 'SKU', width: 110},
            {label: 'BOLE', width: 80, align: 'right'},
            {label: 'PIASSA', width: 80, align: 'right'},
            {label: 'Total Qty', width: 95, align: 'right'},
            {label: 'Valuation', width: 95, align: 'right'},
            {label: 'Status', width: 96},
          ],
          rows: [
            ['Refined Sugar', 'Sweeteners & Spices', 'RAW-SUG-001', '7.0 kg', '3.0 kg', '10.0 kg', '850', 'Low Stock'],
            ['Yirgacheffe Coffee', 'Raw Materials', 'RAW-COF-003', '16.0 kg', '8.0 kg', '24.0 kg', '16,320', 'Healthy'],
            ['Mango Concentrate', 'Raw Materials', 'RAW-MNG-002', '14.4 kg', '8.5 kg', '22.9 kg', '3,779', 'Healthy'],
            ['Teff Flour (White)', 'Bakery Items', 'RAW-TEF-005', '80.0 kg', '25.0 kg', '105.0 kg', '14,175', 'Healthy'],
            ['Extra Virgin Olive Oil', 'Raw Materials', 'RAW-OIL-012', '0.0 Btl', '0.0 Btl', '0.0 Btl', '0', 'Out of Stock'],
          ],
        })}

        <!-- Callout box explaining Raw Materials Only, Category & Available-Stock Transfers -->
        <rect x="232" y="426" width="866" height="176" rx="12" fill="#EBF5FF" stroke="#0787F5" stroke-width="1.4" />
        <text x="252" y="454" font-size="13.5" font-weight="bold" fill="#0787F5">Raw-Materials-Only Inventory, Category Columns &amp; Available-Stock Transfers</text>
        <text x="252" y="478" font-size="11.2" fill="#000000">• Raw Materials Only: Inventory displays Raw Materials + Category across every tab; Recipe-created products appear in Products only.</text>
        <text x="252" y="500" font-size="11.2" fill="#000000">• Stock Transfer Between Stores: Shows "Raw Material / Transfer Item" filtered strictly to items currently available (&gt; 0) in source branch.</text>
        <text x="252" y="522" font-size="11.2" fill="#000000">• Receive Stock &amp; Stock Out / Adjustment: Select from Raw Materials only (Stock Out lists currently available branch stock; Expired Raw Material).</text>
        <text x="252" y="544" font-size="11.2" fill="#000000">• Stock Receive Queue: Purchases start as Pending Verification — Inventory Officer Verifies, Confirms Receipt (adds stock), or Rejects.</text>
        <text x="252" y="566" font-size="11.2" fill="#000000">• Top-Right Export Report &amp; Pagination: Exports SKU, Raw Material, Category, Unit, Qty, Unit Cost &amp; Valuation to PDF / Excel / CSV / Print.</text>
      `,
    })
  );

  // 5B. Stock Receive Queue & Confirm Delete Dialog
  add(
    'receiveQueue',
    'Figure 5B: Inventory Stock Receive Queue (Verify / Confirm Receipt / Reject) & Confirm Delete Modal',
    appShellSvg({
      activeNav: 'Inventory',
      expandInventory: true,
      activeInvSub: 'Stock Receive Queue',
      pageTitle: 'Inventory — Stock Receive Queue',
      pageSubtitle: 'Verify pending supplier purchases, confirm physical receipt into branch stock, or reject with reason',
      topRightButtons: [{label: 'Export Report'}],
      bodySvg: `
        <!-- 4 Workflow KPI Cards -->
        <rect x="232" y="136" width="206" height="68" rx="10" fill="#ffffff" stroke="#0787F5" stroke-width="1.3" />
        <text x="246" y="158" font-size="10.5" font-weight="bold" fill="#000000">Pending Receipts</text>
        <text x="246" y="186" font-size="18" font-weight="bold" fill="#D97706">2</text>

        <rect x="452" y="136" width="206" height="68" rx="10" fill="#ffffff" stroke="#0787F5" stroke-width="1.3" />
        <text x="466" y="158" font-size="10.5" font-weight="bold" fill="#000000">Verified Receipts</text>
        <text x="466" y="186" font-size="18" font-weight="bold" fill="#0787F5">1</text>

        <rect x="672" y="136" width="206" height="68" rx="10" fill="#ffffff" stroke="#0787F5" stroke-width="1.3" />
        <text x="686" y="158" font-size="10.5" font-weight="bold" fill="#000000">Received Stock</text>
        <text x="686" y="186" font-size="18" font-weight="bold" fill="#059669">14</text>

        <rect x="892" y="136" width="206" height="68" rx="10" fill="#ffffff" stroke="#0787F5" stroke-width="1.3" />
        <text x="906" y="158" font-size="10.5" font-weight="bold" fill="#000000">Rejected Receipts</text>
        <text x="906" y="186" font-size="18" font-weight="bold" fill="#DC2626">1</text>

        ${tableSvg({
          x: 232,
          y: 218,
          w: 866,
          cols: [
            {label: 'GRN / PO #', width: 130},
            {label: 'Item & Qty', width: 210},
            {label: 'Branch Store', width: 130},
            {label: 'Status', width: 156},
            {label: 'Verification Actions', width: 240, align: 'right'},
          ],
          rows: [
            ['PO-2026-041', 'Refined Sugar (50 kg)', 'Bole Main', 'PENDING', 'Verify  |  Reject'],
            ['PO-2026-040', 'Coffee Beans (30 kg)', 'Bole Main', 'PENDING (VERIFIED)', 'Confirm Receipt  |  Reject'],
            ['PO-2026-039', 'Teff Flour (100 kg)', 'Piassa Store', 'ACTIVE (RECEIVED)', 'Stock Added · Print GRN'],
          ],
        })}

        <!-- Confirm Delete Dialog Sample Preview -->
        <rect x="232" y="384" width="866" height="218" rx="12" fill="#F8FAFC" stroke="#0787F5" stroke-width="1.6" />
        <text x="254" y="412" font-size="13.5" font-weight="bold" fill="#0787F5">Standard Deletion Confirmation Dialog ("Confirm Delete")</text>
        <rect x="292" y="428" width="746" height="154" rx="12" fill="#ffffff" stroke="#0787F5" stroke-width="1.5" />
        <text x="316" y="458" font-size="14" font-weight="bold" fill="#0787F5">Confirm Delete Record</text>
        <text x="316" y="484" font-size="11.5" fill="#000000">Are you sure you want to delete this item? Historical invoices, stock history, and audit trails remain preserved.</text>
        <rect x="758" y="520" width="110" height="36" rx="8" fill="#ffffff" stroke="#0787F5" stroke-width="1.3" />
        <text x="813" y="542" text-anchor="middle" font-size="11.5" font-weight="bold" fill="#000000">Cancel</text>
        <rect x="880" y="520" width="136" height="36" rx="8" fill="#DC2626" />
        <text x="948" y="542" text-anchor="middle" font-size="11.5" font-weight="bold" fill="#ffffff">Confirm Delete</text>
      `,
    })
  );

  // 6. Raw Materials Module (Available Raw Material, My Usage & Requisition Queue)
  add(
    'stockRequests',
    'Figure 6: Raw Materials Module — Available Raw Material, My Usage & Requisition Queue (Sidebar Sub-Items)',
    appShellSvg({
      activeNav: 'Raw Materials',
      expandRawMaterials: true,
      activeRawSub: 'Available Raw Material',
      pageTitle: 'Raw Materials Module',
      pageSubtitle: 'Navigate Available Raw Material, My Usage & Requisition Queue from the Left Sidebar',
      topRightButtons: [
        {label: 'Export Report'},
        {label: '+ Request Raw Material', primary: true},
      ],
      bodySvg: `
        <!-- Context Header & Filters (No Duplicate Page Tab Bar; Navigation Lives in Sidebar) -->
        <rect x="232" y="136" width="866" height="36" rx="9" fill="#ffffff" stroke="#0787F5" stroke-width="1.2" />
        <text x="248" y="158" font-size="11.5" font-weight="bold" fill="#0787F5">Available Raw Material (3 Active Batches)</text>
        <rect x="646" y="141" width="248" height="26" rx="7" fill="#F8FAFC" stroke="#0787F5" stroke-width="1" />
        <text x="658" y="158" font-size="10.2" fill="#475569">Search ID, material, SKU, barcode...</text>
        <rect x="904" y="141" width="182" height="26" rx="7" fill="#ffffff" stroke="#0787F5" stroke-width="1" />
        <text x="916" y="158" font-size="10.2" fill="#000000">Branch: All Branches</text>

        <!-- Available Raw Material Table with Full ID, SKU/Barcode, Category, Approved/Used/Remaining & Finish Batch -->
        ${tableSvg({
          x: 232,
          y: 184,
          w: 866,
          cols: [
            {label: 'Raw Material ID', width: 120},
            {label: 'Raw Material', width: 145},
            {label: 'SKU / Barcode', width: 135},
            {label: 'Category', width: 110},
            {label: 'Approved', width: 82, align: 'right'},
            {label: 'Used/Prod', width: 84, align: 'right'},
            {label: 'Remaining', width: 84, align: 'right'},
            {label: 'Action', width: 106, align: 'right'},
          ],
          rows: [
            ['ALC-2026-2655', 'Refined Sugar', 'RAW-SUG-001', 'Ingredients', '15.0 kg', '0.40 kg', '14.60 kg', 'View · Finish Batch'],
            ['ALC-2026-2690', 'Coffee Beans', 'RAW-COF-002', 'Beverages', '5.0 kg', '1.25 kg', '3.75 kg', 'View · Finish Batch'],
            ['ALC-2026-2701', 'Black Tea', 'RAW-TEA-003', 'Beverages', '2.0 kg', '0.30 kg', '1.70 kg', 'View · Finish Batch'],
          ],
        })}

        <!-- End-to-End Lifecycle & Finish Batch ALC-2026-2655 Box -->
        <rect x="232" y="372" width="866" height="232" rx="12" fill="#ffffff" stroke="#0787F5" stroke-width="1.4" />
        <text x="252" y="400" font-size="13.5" font-weight="bold" fill="#0787F5">End-to-End Raw Materials -&gt; Recipes Preparation -&gt; Products -&gt; Finish Batch (ALC-2026-2655)</text>
        <text x="252" y="426" font-size="11.2" fill="#000000">1. Purchase &amp; Receive: Purchasing Officer logs purchase -&gt; Inventory Officer confirms in Stock Receive Queue -&gt; adds Warehouse Stock.</text>
        <text x="252" y="450" font-size="11.2" fill="#000000">2. Request &amp; Approve: Salesperson requests raw materials in Requisition Queue -&gt; Inventory Officer approves -&gt; opens Available Raw Material.</text>
        <text x="252" y="474" font-size="11.2" fill="#000000">3. Prepare in Recipes Module: Privileged roles (branch Sales Manager or Super Admin) click "Prepare" in Recipes -&gt; moves stock into Products.</text>
        <text x="252" y="498" font-size="11.2" fill="#000000">4. Finish Batch (My Usage / Available): Enter Returned Qty on ALC-2026-2655 -&gt; Actual Consumed = Issued - Returned; Variance = Used - Consumed.</text>
        <text x="252" y="522" font-size="11.2" fill="#059669" font-weight="bold">5. Variance Outcomes: Return 0.60 kg -&gt; NORMAL (0 ETB)  |  Return 0.70 kg -&gt; MORE (+0.10 kg / +11 ETB gain).</text>
        <text x="252" y="546" font-size="11.2" fill="#DC2626" font-weight="bold">6. Physical Shortage: Return 0.50 kg -&gt; LOSS (-0.10 kg / -11 ETB, fires Variance Loss Alert &amp; updates Dashboard Pie Chart).</text>
        <text x="252" y="570" font-size="11" fill="#000000">Note: All sub-views (Available Raw Material, My Usage, Requisition Queue) live in the Sidebar dropdown &amp; every action is recorded in Audit Logs.</text>
      `,
    })
  );

  // 7. Recipes
  add(
    'recipes',
    'Figure 7: Recipes & Cost-Synced Pricing — Ingredient Purchase Cost, Manual Selling Price & Profit/Loss Preview',
    appShellSvg({
      activeNav: 'Recipes',
      pageTitle: 'Recipes & Product Preparation Rules',
      pageSubtitle: 'Auto-compute cost from ingredient purchase prices, edit/clear manual selling price with Profit/Loss, & prepare into Products',
      topRightButtons: [
        {label: 'Export Report'},
        {label: '+ Create Recipe', primary: true},
      ],
      bodySvg: `
        <!-- Recipe Card 1 -->
        <rect x="232" y="138" width="424" height="236" rx="12" fill="#ffffff" stroke="#0787F5" stroke-width="1.5" />
        <text x="252" y="164" font-size="14.5" font-weight="bold" fill="#0787F5">Cup of Tea (SKU: MENU-TEA-01 | BC: 890112)</text>
        <text x="252" y="184" font-size="10.5" fill="#000000">Cost: 8.50 ETB · Sell Price: 35.00 ETB · Profit: +26.50 ETB/Cup (75.7%)</text>
        <line x1="252" y1="196" x2="636" y2="196" stroke="#0787F5" stroke-width="1" opacity="0.4" />
        <text x="252" y="216" font-size="10.8" font-weight="bold" fill="#000000">Raw Material &amp; ID | SKU/BC | Cost | Approved / Used / Rem</text>
        <text x="252" y="238" font-size="10.8" fill="#000000">• Sugar (ALC-2655) | 110 ETB/kg | Appr: 15 | Used: 0.4 | Rem: 14.6 kg</text>
        <text x="252" y="260" font-size="10.8" fill="#000000">• Black Tea (ALC-2701) | 300 ETB/kg | Appr: 2 | Used: 0.3 | Rem: 1.7 kg</text>
        <text x="252" y="282" font-size="10.8" fill="#059669" font-weight="bold">Live Profit / Loss Indicator synced directly to Products &amp; POS</text>
        <rect x="252" y="320" width="120" height="32" rx="8" fill="#ffffff" stroke="#0787F5" stroke-width="1.2" />
        <text x="312" y="340" text-anchor="middle" font-size="11" font-weight="bold" fill="#000000">Edit Recipe</text>
        <rect x="384" y="320" width="176" height="32" rx="8" fill="#0787F5" />
        <text x="472" y="340" text-anchor="middle" font-size="11" font-weight="bold" fill="#ffffff">Prepare Into Products</text>

        <!-- Recipe Card 2 -->
        <rect x="674" y="138" width="424" height="236" rx="12" fill="#ffffff" stroke="#0787F5" stroke-width="1.5" />
        <text x="694" y="164" font-size="14.5" font-weight="bold" fill="#0787F5">Spiced Macchiato (SKU: MENU-MAC-01 | BC: 890118)</text>
        <text x="694" y="184" font-size="10.5" fill="#000000">Cost: 22.00 ETB · Sell Price: 50.00 ETB · Profit: +28.00 ETB/Cup (56.0%)</text>
        <line x1="694" y1="196" x2="1078" y2="196" stroke="#0787F5" stroke-width="1" opacity="0.4" />
        <text x="694" y="216" font-size="10.8" font-weight="bold" fill="#000000">Raw Material &amp; ID | SKU/BC | Cost | Approved / Used / Rem</text>
        <text x="694" y="238" font-size="10.8" fill="#000000">• Sugar (ALC-2655) | 110 ETB/kg | Appr: 15 | Used: 0.4 | Rem: 14.6 kg</text>
        <text x="694" y="260" font-size="10.8" fill="#000000">• Coffee (ALC-2690) | 420 ETB/kg | Appr: 5 | Used: 1.25 | Rem: 3.75 kg</text>
        <text x="694" y="282" font-size="10.8" fill="#000000">• Cardamom Spice | 450 ETB/kg | Store: 3.2 kg</text>
        <rect x="694" y="320" width="120" height="32" rx="8" fill="#ffffff" stroke="#0787F5" stroke-width="1.2" />
        <text x="754" y="340" text-anchor="middle" font-size="11" font-weight="bold" fill="#000000">Edit Recipe</text>
        <rect x="826" y="320" width="176" height="32" rx="8" fill="#0787F5" />
        <text x="914" y="340" text-anchor="middle" font-size="11" font-weight="bold" fill="#ffffff">Prepare Into Products</text>

        <rect x="232" y="392" width="866" height="210" rx="12" fill="#ffffff" stroke="#0787F5" stroke-width="1.4" />
        <text x="252" y="420" font-size="13.5" font-weight="bold" fill="#0787F5">Unified Manual Recipe, Special Options &amp; Live Profit / Loss Synchronization</text>
        <text x="252" y="446" font-size="11.0" fill="#000000">1. Unified Manual Entry: Type "Recipe Title &amp; Finished Product Name" + pick "Product Category" (Food, Soft Drink, Cold Drink, Pizza, Burger).</text>
        <text x="252" y="470" font-size="11.0" fill="#000000">2. Prepare Initial Batches Now (Optional): Leave 0 to configure only; &gt; 0 immediately deducts Raw Materials into Products on save.</text>
        <text x="252" y="494" font-size="11.0" fill="#059669" font-weight="bold">3. Auto Cost &amp; "Use Cost Price": Sums ingredient costs, previews live +Profit / -Loss, and syncs directly to Products &amp; POS.</text>
        <text x="252" y="518" font-size="11.0" fill="#000000">4. Branch Applicability &amp; Manual Override: Apply to All Branches or selected branches; optional override if role grants privilege.</text>
        <text x="252" y="542" font-size="11.0" fill="#000000">5. Branch-Scoped Prepare: Sales Managers prepare assigned branch; Super Admin picks Target Branch -&gt; deducts Raw Materials into Products.</text>
      `,
    })
  );

  // 8. Purchases
  add(
    'purchases',
    'Figure 8: Purchases & Inline Material Intake — Purchase ID, Material Name, Category, Cost, Qty & Actions',
    appShellSvg({
      activeNav: 'Purchases',
      pageTitle: 'Purchases & Raw Material Intake',
      pageSubtitle: 'Register purchased materials directly (no product picker) -> Inventory confirms receipt into Raw Materials Stock',
      topRightButtons: [
        {label: '+ Record Purchase', primary: true},
        {label: 'Export Report'},
      ],
      bodySvg: `
        <rect x="232" y="136" width="380" height="34" rx="9" fill="#ffffff" stroke="#0787F5" stroke-width="1.2" />
        <text x="246" y="157" font-size="11" fill="#475569">Search Purchase ID, material name, category, supplier...</text>

        ${tableSvg({
          x: 232,
          y: 186,
          w: 866,
          cols: [
            {label: 'Purchase ID', width: 120},
            {label: 'Purchase Material Name', width: 205},
            {label: 'Category', width: 145},
            {label: 'Cost (ETB)', width: 120, align: 'right'},
            {label: 'Qty', width: 96, align: 'right'},
            {label: 'Actions', width: 180, align: 'right'},
          ],
          rows: [
            ['GRN-2026-041', 'Refined Cane Sugar (Wonji)', 'Dry & Sweeteners', '110 / KG', '50 KG', 'View · Edit · Del'],
            ['GRN-2026-040', 'Arabica Coffee Beans', 'Beverage Ingredients', '420 / KG', '30 KG', 'View · Edit · Del'],
            ['GRN-2026-039', 'White Teff Flour (Adaa)', 'Grains & Flours', '120 / KG', '100 KG', 'View · Edit · Del'],
            ['GRN-2026-038', 'Cardamom Pods Grade A', 'Spices & Herbs', '450 / KG', '10 KG', 'View · Edit · Del'],
          ],
        })}

        <rect x="232" y="404" width="866" height="198" rx="12" fill="#ffffff" stroke="#0787F5" stroke-width="1.4" />
        <text x="252" y="432" font-size="13.5" font-weight="bold" fill="#0787F5">Inline Purchase Intake -&gt; Stock Receive Queue -&gt; Raw Materials &amp; Recipe Sync</text>
        <text x="252" y="458" font-size="11.2" fill="#000000">1. Add-Product-Style Form: Register Purchase Material Name, Category, Unit, SKU, Barcode, Cost &amp; Qty (no Select Product picker).</text>
        <text x="252" y="482" font-size="11.2" fill="#000000">2. Inventory Verification: Submits as Pending Verification; Inventory Officer confirms in Stock Receive Queue to create/stock item.</text>
        <text x="252" y="506" font-size="11.2" fill="#000000">3. Requisition Flow: Once in Stock, Salesperson/Manager requests Raw Materials -&gt; Approved by Inventory -&gt; Available Raw Material.</text>
        <text x="252" y="530" font-size="11.2" fill="#000000">4. Automatic Sync: Updating received purchase cost re-syncs ingredient cost &amp; dependent Recipe batch/unit costs automatically.</text>
        <text x="252" y="554" font-size="11.2" fill="#000000">5. Actions (View, Edit, Delete): View/Print single GRN, edit purchase lines, confirm delete safely, or Export Report.</text>
      `,
    })
  );

  // 9. Sales & POS
  add(
    'sales',
    'Figure 9: Sales Orders & POS Checkout — Filter By Dropdown (Category / Date / Product / Branch / Payment) & Top-Right Actions',
    appShellSvg({
      activeNav: 'Sales & POS',
      pageTitle: 'Sales Orders & POS Checkout',
      pageSubtitle: 'Recipe-configured products & direct-sale items received in stock, Products deduction (SALE_OUT) & single receipt print',
      topRightButtons: [
        {label: '+ New Sale / POS', primary: true},
        {label: 'Import POS'},
        {label: 'Print All Sales'},
        {label: 'Export Report'},
      ],
      bodySvg: `
        <!-- Clean Filter Bar (Top-Right Actions Above, "Filter by" Dropdown + Contextual Sub-Filter Below) -->
        <rect x="232" y="136" width="866" height="68" rx="12" fill="#ffffff" stroke="#0787F5" stroke-width="1.3" />
        <rect x="246" y="146" width="380" height="32" rx="8" fill="#ffffff" stroke="#0787F5" stroke-width="1.2" />
        <text x="260" y="166" font-size="11" fill="#475569">Search invoice #, customer, sold product...</text>
        <text x="642" y="166" font-size="11" font-weight="bold" fill="#000000">Filter by:</text>
        <rect x="698" y="146" width="210" height="32" rx="8" fill="#EBF5FF" stroke="#0787F5" stroke-width="1.3" />
        <text x="712" y="166" font-size="11" font-weight="bold" fill="#0787F5">Category (Product Category) v</text>
        <rect x="920" y="146" width="164" height="32" rx="8" fill="#ffffff" stroke="#0787F5" stroke-width="1.2" />
        <text x="934" y="166" font-size="11" fill="#000000">Category: Food v</text>
        <text x="248" y="195" font-size="10.2" fill="#0787F5" font-weight="bold">Filter by options: All Filters · Category · Date Range · Product · Branch · Payment Method (CASH / TELEBIRR / BANK / CARD)</text>

        <!-- POS Modal Line-Item Column Header Preview -->
        <rect x="232" y="214" width="866" height="166" rx="12" fill="#ffffff" stroke="#0787F5" stroke-width="1.5" />
        <text x="250" y="238" font-size="12.5" font-weight="bold" fill="#0787F5">POS Checkout Modal — Sellable Products (Recipe Items &amp; Direct Stock Items)</text>
        <text x="250" y="260" font-size="10.5" font-weight="bold" fill="#000000">Sellable Product (SKU · Stock · Recipe / Direct Stock)</text>
        <text x="615" y="260" font-size="10.5" font-weight="bold" fill="#000000">Amount (Qty)</text>
        <text x="720" y="260" font-size="10.5" font-weight="bold" fill="#000000">Unit Price (ETB)</text>
        <text x="860" y="260" font-size="10.5" font-weight="bold" fill="#000000">Total (ETB)</text>
        <text x="985" y="260" font-size="10.5" font-weight="bold" fill="#000000">Action</text>
        <rect x="250" y="268" width="350" height="30" rx="7" fill="#ffffff" stroke="#0787F5" stroke-width="1.2" />
        <text x="262" y="287" font-size="11" fill="#000000">Packed Water 500ml (RET-WAT-005 · Stock: 140) Direct</text>
        <rect x="615" y="268" width="90" height="30" rx="7" fill="#ffffff" stroke="#0787F5" stroke-width="1.2" />
        <text x="630" y="287" font-size="11" fill="#000000">4</text>
        <rect x="720" y="268" width="120" height="30" rx="7" fill="#ffffff" stroke="#0787F5" stroke-width="1.2" />
        <text x="734" y="287" font-size="11" fill="#000000">30</text>
        <rect x="855" y="268" width="110" height="30" rx="7" fill="#F8FAFC" stroke="#0787F5" stroke-width="1" />
        <text x="870" y="287" font-size="11" font-weight="bold" fill="#000000">120.00</text>
        <text x="995" y="287" font-size="11" font-weight="bold" fill="#DC2626">Remove</text>

        <rect x="250" y="308" width="830" height="58" rx="9" fill="#EBF5FF" stroke="#0787F5" stroke-width="1" />
        <text x="266" y="329" font-size="11" font-weight="bold" fill="#0787F5">Products Stock Impact (Auto-Deducted on Sale) · Recipe Items &amp; Direct-Sale Received Goods</text>
        <text x="266" y="349" font-size="11" fill="#000000">Packed Water 500ml: 140 Bottle -&gt; 136 Bottle remaining (-4 SALE_OUT) | Discount Mode (% / Fixed ETB pre-15% VAT)</text>

        ${tableSvg({
          x: 232,
          y: 392,
          w: 866,
          cols: [
            {label: 'Invoice #', width: 112},
            {label: 'Customer', width: 105},
            {label: 'Product Category', width: 115},
            {label: 'Product Name', width: 176},
            {label: 'Branch', width: 74},
            {label: 'Payment', width: 74},
            {label: 'Total', width: 85, align: 'right'},
            {label: 'Actions', width: 125, align: 'right'},
          ],
          rows: [
            ['INV-2026-8606', 'Walk-in', 'Food, Soft Drink', '5x Cup of Tea, 4x Water', 'GM-BOLE', 'CASH', '313', 'Receipt · Edit · Del'],
            ['INV-2026-8605', 'Selam K.', 'Food, Cold Drink', '8x Tea, 7x Macchiato', 'GM-BOLE', 'TELEBIRR', '630', 'Receipt · Edit · Del'],
            ['INV-2026-8604', 'Biruk A.', 'Cold Drink', '4x Spiced Coffee', 'GM-PIAS', 'CARD', '200', 'Receipt · Edit · Del'],
          ],
        })}
      `,
    })
  );

  // 10. Reports
  add(
    'reports',
    'Figure 10: Enterprise Reports & P&L Analytics — Top-Right "Select Report" Dropdown & Export Toolbar',
    appShellSvg({
      activeNav: 'Reports',
      pageTitle: 'Reports & Profit/Loss Analytics',
      pageSubtitle: 'Financial P&L, stock valuation, recipe usage, and salesperson raw-material variance reporting',
      topRightButtons: [
        {label: 'Select Report: Financial P&L v'},
        {label: 'Export Report v'},
      ],
      bodySvg: `
        <!-- Filter Bar (Branch + Date Range) & Select Report Dropdown Callout -->
        <rect x="232" y="136" width="684" height="36" rx="10" fill="#ffffff" stroke="#0787F5" stroke-width="1.2" />
        <text x="248" y="158" font-size="11" fill="#000000">Branch: All Branches v   |   From: 2026-11-01   To: 2026-11-25   |   Status: ALL v</text>

        <!-- Select Report + Export Dropdown Illustration -->
        <rect x="932" y="124" width="166" height="148" rx="10" fill="#ffffff" stroke="#0787F5" stroke-width="1.5" />
        <text x="946" y="144" font-size="10.5" font-weight="bold" fill="#0787F5">Select Report Options:</text>
        <text x="946" y="162" font-size="10.2" fill="#000000">• Financial P&amp;L</text>
        <text x="946" y="178" font-size="10.2" fill="#000000">• Stock Valuation</text>
        <text x="946" y="194" font-size="10.2" fill="#000000">• Sales Summary</text>
        <text x="946" y="210" font-size="10.2" fill="#000000">• Purchase Summary</text>
        <text x="946" y="226" font-size="10.2" fill="#000000">• Allocation Variance</text>
        <text x="946" y="242" font-size="10.2" fill="#000000">• Recipe &amp; Production</text>
        <text x="946" y="258" font-size="10.2" fill="#000000">• User &amp; Audit Summary</text>

        <!-- P&L + Discount Summary Cards -->
        <rect x="232" y="188" width="164" height="74" rx="10" fill="#ffffff" stroke="#0787F5" stroke-width="1.3" />
        <text x="244" y="210" font-size="10.5" font-weight="bold" fill="#000000">Total Revenue</text>
        <text x="244" y="242" font-size="16" font-weight="bold" fill="#0787F5">198,400 ETB</text>

        <rect x="408" y="188" width="164" height="74" rx="10" fill="#ffffff" stroke="#0787F5" stroke-width="1.3" />
        <text x="420" y="210" font-size="10.5" font-weight="bold" fill="#000000">Gross Profit</text>
        <text x="420" y="242" font-size="16" font-weight="bold" fill="#059669">64,120 ETB</text>

        <rect x="584" y="188" width="164" height="74" rx="10" fill="#ffffff" stroke="#0787F5" stroke-width="1.3" />
        <text x="596" y="210" font-size="10.5" font-weight="bold" fill="#000000">Total Discounts Given</text>
        <text x="596" y="242" font-size="16" font-weight="bold" fill="#0787F5">4,850 ETB</text>

        <rect x="760" y="188" width="154" height="74" rx="10" fill="#ffffff" stroke="#0787F5" stroke-width="1.3" />
        <text x="772" y="210" font-size="10.5" font-weight="bold" fill="#000000">% vs Fixed Split</text>
        <text x="772" y="242" font-size="13" font-weight="bold" fill="#0787F5">2,900 / 1,950</text>

        ${tableSvg({
          x: 232,
          y: 280,
          w: 866,
          cols: [
            {label: 'Branch / Category', width: 230},
            {label: 'Orders', width: 110, align: 'right'},
            {label: 'Revenue (ETB)', width: 170, align: 'right'},
            {label: 'Discounts (ETB)', width: 170, align: 'right'},
            {label: 'Net Profit (ETB)', width: 186, align: 'right'},
          ],
          rows: [
            ['Bole Main Branch — Beverages', '312', '112,400', '2,650', '44,200'],
            ['Piassa Branch — Beverages', '168', '54,600', '1,400', '18,720'],
            ['Bole Main — Retail Goods', '94', '31,400', '800', '1,200'],
          ],
        })}

        <rect x="232" y="458" width="866" height="142" rx="12" fill="#ffffff" stroke="#0787F5" stroke-width="1.4" />
        <text x="252" y="486" font-size="13.5" font-weight="bold" fill="#0787F5">Top-Right "Select Report" Dropdown, Branch Filter &amp; Unified Export</text>
        <text x="252" y="512" font-size="11.2" fill="#000000">• Choose any of the 8 reports cleanly from the top-right "Select Report" dropdown directly beside "Export Report".</text>
        <text x="252" y="536" font-size="11.2" fill="#000000">• Filter dynamically by Branch, Date Range, and Page Size (5, 10, 50, 100, All) above each table.</text>
        <text x="252" y="560" font-size="11.2" fill="#000000">• Click "Export Report" for As PDF, As Excel (.xlsx), As CSV, or Print respecting active report &amp; filters.</text>
      `,
    })
  );

  // 11. Alerts
  add(
    'alerts',
    'Figure 11: Alerts & Automated Reorder Triggers — RBAC-Scoped Visibility, All Alerts Dropdown & 3-Column Card Grid',
    appShellSvg({
      activeNav: 'Alerts',
      pageTitle: 'Alerts & Automated Reorder Triggers',
      pageSubtitle: 'Role-scoped operational & security notifications with All Alerts dropdown beside Branch Filter',
      topRightButtons: [
        {label: 'Configure Alert Rules'},
        {label: 'Export Report'},
        {label: 'Mark All Read', primary: true},
      ],
      bodySvg: `
        <!-- Toolbar: All Alerts Dropdown directly before All Branches Dropdown -->
        <rect x="232" y="136" width="210" height="34" rx="9" fill="#ffffff" stroke="#0787F5" stroke-width="1.3" />
        <text x="246" y="157" font-size="11" font-weight="bold" fill="#0787F5">All Alerts (8) v</text>
        <rect x="454" y="136" width="190" height="34" rx="9" fill="#ffffff" stroke="#0787F5" stroke-width="1.3" />
        <text x="468" y="157" font-size="11" fill="#000000">All Branches v</text>
        <text x="1098" y="157" text-anchor="end" font-size="10.5" font-weight="bold" fill="#000000">Page Size: 10 v · Showing 1-6</text>

        <!-- 3-Column RBAC-Style Alert Card Grid (Zero Pills) -->
        <rect x="232" y="186" width="278" height="148" rx="14" fill="#ffffff" stroke="#0787F5" stroke-width="1.5" />
        <text x="250" y="212" font-size="12" font-weight="bold" fill="#DC2626">CRITICAL · Out of Stock</text>
        <text x="250" y="234" font-size="11" font-weight="bold" fill="#000000">Fresh Whole Milk (RAW-MLK-005)</text>
        <text x="250" y="254" font-size="10.2" fill="#475569">Bole Main &amp; Piassa reached 0.0 L.</text>
        <line x1="250" y1="292" x2="492" y2="292" stroke="#0787F5" stroke-width="0.9" opacity="0.4" />
        <text x="250" y="316" font-size="10.5" font-weight="bold" fill="#0787F5">Quick Reorder · Mark Read</text>

        <rect x="526" y="186" width="278" height="148" rx="14" fill="#ffffff" stroke="#0787F5" stroke-width="1.5" />
        <text x="544" y="212" font-size="12" font-weight="bold" fill="#D97706">WARNING · Low Stock</text>
        <text x="544" y="234" font-size="11" font-weight="bold" fill="#000000">Refined Sugar (RAW-SUG-001)</text>
        <text x="544" y="254" font-size="10.2" fill="#475569">9.0 kg remaining (Reorder: 15.0 kg).</text>
        <line x1="544" y1="292" x2="786" y2="292" stroke="#0787F5" stroke-width="0.9" opacity="0.4" />
        <text x="544" y="316" font-size="10.5" font-weight="bold" fill="#0787F5">Quick Reorder · Mark Read</text>

        <rect x="820" y="186" width="278" height="148" rx="14" fill="#ffffff" stroke="#0787F5" stroke-width="1.5" />
        <text x="838" y="212" font-size="12" font-weight="bold" fill="#DC2626">VARIANCE LOSS · ALC-2655</text>
        <text x="838" y="234" font-size="11" font-weight="bold" fill="#000000">Sugar Settlement Shortage</text>
        <text x="838" y="254" font-size="10.2" fill="#475569">Dawit T. settled -0.10 kg (-11 ETB).</text>
        <line x1="838" y1="292" x2="1080" y2="292" stroke="#0787F5" stroke-width="0.9" opacity="0.4" />
        <text x="838" y="316" font-size="10.5" font-weight="bold" fill="#0787F5">View Variance · Mark Read</text>

        <rect x="232" y="352" width="278" height="148" rx="14" fill="#ffffff" stroke="#0787F5" stroke-width="1.5" />
        <text x="250" y="378" font-size="12" font-weight="bold" fill="#D97706">EXPIRY · BCH-44021</text>
        <text x="250" y="400" font-size="11" font-weight="bold" fill="#000000">Whole Butter Expiring in 14d</text>
        <text x="250" y="420" font-size="10.2" fill="#475569">6.5 kg remaining at Bole Main Store.</text>
        <line x1="250" y1="458" x2="492" y2="458" stroke="#0787F5" stroke-width="0.9" opacity="0.4" />
        <text x="250" y="482" font-size="10.5" font-weight="bold" fill="#0787F5">Prioritize FEFO · Mark Read</text>

        <rect x="526" y="352" width="572" height="148" rx="14" fill="#EBF5FF" stroke="#0787F5" stroke-width="1.5" />
        <text x="546" y="380" font-size="12.5" font-weight="bold" fill="#0787F5">SECURITY ALERTS (Users Admin Privilege Only)</text>
        <text x="546" y="404" font-size="11" fill="#000000">• Failed Login &amp; Password Expiry alerts are hidden from Salesperson &amp; non-User-Admin roles.</text>
        <text x="546" y="426" font-size="11" fill="#000000">• Variance Loss alerts appear only to Requisitions / Reports / View All Allocations holders.</text>
        <text x="546" y="448" font-size="11" fill="#000000">• Low Stock, Out of Stock &amp; Expiry alerts respect assigned Branch Scope &amp; Stock privileges.</text>
        <text x="546" y="476" font-size="10.5" font-weight="bold" fill="#0787F5">Synced identically across Alerts Page, Header Bell &amp; Mark All Read API</text>
      `,
    })
  );

  // 12. Roles & 75 Privileges
  add(
    'roles',
    'Figure 12: Dynamic Role & RBAC Matrix — X/75 Privileges, Per-Role OTP Expiry & Matrix Modal',
    appShellSvg({
      activeNav: 'Roles',
      pageTitle: 'Dynamic Role & RBAC Matrix',
      pageSubtitle: 'Control module visibility, action permissions, OTP expiration minutes, and 5 special privileges per role',
      topRightButtons: [{label: '+ Define New Role', primary: true}],
      bodySvg: `
        <!-- Role Card 1 -->
        <rect x="232" y="138" width="278" height="146" rx="14" fill="#ffffff" stroke="#0787F5" stroke-width="1.6" />
        <text x="250" y="168" font-size="15" font-weight="bold" fill="#0787F5">Super Admin</text>
        <text x="250" y="194" font-size="11" fill="#000000">Full unrestricted control across all</text>
        <text x="250" y="210" font-size="11" fill="#000000">branches, RBAC, security &amp; settings.</text>
        <line x1="250" y1="246" x2="492" y2="246" stroke="#0787F5" stroke-width="0.9" opacity="0.4" />
        <text x="250" y="268" font-size="11" font-weight="bold" fill="#000000">75/75 Privileges · OTP: 5m</text>
        <text x="492" y="268" text-anchor="end" font-size="10.5" fill="#000000">System Default</text>

        <!-- Role Card 2 -->
        <rect x="526" y="138" width="278" height="146" rx="14" fill="#ffffff" stroke="#0787F5" stroke-width="1.6" />
        <text x="544" y="168" font-size="15" font-weight="bold" fill="#0787F5">Stock Controller</text>
        <text x="544" y="194" font-size="11" fill="#000000">Handles inventory intake, receive queue,</text>
        <text x="544" y="210" font-size="11" fill="#000000">branch transfers &amp; raw material approvals.</text>
        <line x1="544" y1="246" x2="786" y2="246" stroke="#0787F5" stroke-width="0.9" opacity="0.4" />
        <text x="544" y="268" font-size="11" font-weight="bold" fill="#000000">34/75 Privileges · OTP: 5m</text>
        <text x="786" y="268" text-anchor="end" font-size="10.5" fill="#000000">System Default</text>

        <!-- Role Card 3 -->
        <rect x="820" y="138" width="278" height="146" rx="14" fill="#ffffff" stroke="#0787F5" stroke-width="1.6" />
        <text x="838" y="168" font-size="15" font-weight="bold" fill="#0787F5">Sales Person</text>
        <text x="838" y="194" font-size="11" fill="#000000">Requests raw materials, processes POS</text>
        <text x="838" y="210" font-size="11" fill="#000000">sales &amp; views personal used/remaining stock.</text>
        <line x1="838" y1="246" x2="1080" y2="246" stroke="#0787F5" stroke-width="0.9" opacity="0.4" />
        <text x="838" y="268" font-size="11" font-weight="bold" fill="#000000">18/75 Privileges · OTP: 10m</text>
        <text x="1080" y="268" text-anchor="end" font-size="10.5" fill="#000000">System Default</text>

        <!-- Role Matrix Table Preview -->
        ${tableSvg({
          x: 232,
          y: 302,
          w: 866,
          cols: [
            {label: 'Module Permission Row (14 Modules x 5 Actions + 5 Special = 75 Total)', width: 386},
            {label: 'View', width: 96, align: 'right'},
            {label: 'Create', width: 96, align: 'right'},
            {label: 'Edit', width: 96, align: 'right'},
            {label: 'Delete', width: 96, align: 'right'},
            {label: 'Export', width: 96, align: 'right'},
          ],
          rows: [
            ['Inventory Management (Receive Queue / Transfer / Out)', '[x]', '[x]', '[x]', '[ ]', '[x]'],
            ['Raw Materials Module (Requests & Allocations)', '[x]', '[x]', '[x]', '[ ]', '[x]'],
            ['Purchase Management (Purchase Edit Privilege)', '[x]', '[x]', '[x]', '[ ]', '[x]'],
            ['Sales Orders & POS Checkout', '[x]', '[x]', '[x]', '[ ]', '[x]'],
            ['Special: Reset PW · Manage Users · Recipe Override · All Allocations · Reverse Reqs', '[x]', '[x]', '[x]', '[x]', '5 / 5'],
          ],
        })}
      `,
    })
  );

  // 13. Users
  add(
    'users',
    'Figure 13: User Management — Directory, Role/Branch Assignment & Super Admin Password Reset',
    appShellSvg({
      activeNav: 'Users',
      pageTitle: 'User Directory & Access Control',
      pageSubtitle: 'Create accounts, assign branches & roles, toggle OTP per user, and issue temporary passwords',
      topRightButtons: [
        {label: 'Export Report'},
        {label: '+ Create User', primary: true},
      ],
      bodySvg: `
        <rect x="232" y="136" width="350" height="34" rx="9" fill="#ffffff" stroke="#0787F5" stroke-width="1.2" />
        <text x="246" y="157" font-size="11" fill="#475569">Search by name, username, email, phone, or role...</text>

        ${tableSvg({
          x: 232,
          y: 186,
          w: 866,
          cols: [
            {label: 'Full Name & Username', width: 185},
            {label: 'Email & Phone (OTP)', width: 195},
            {label: 'Role & Branch Scope', width: 205},
            {label: 'Status', width: 91},
            {label: 'Actions', width: 190, align: 'right'},
          ],
          rows: [
            ['Abebe Kebede (@superadmin)', 'superadmin@guansa... · +251911...', 'Super Admin · ALL Branches', 'ACTIVE', 'Edit · Reset PW'],
            ['Dawit Tadesse (@dawit.sales)', 'dawit@guansa... · +251912...', 'Sales Person · Single: Bole', 'ACTIVE', 'Edit · Reset PW · Disable'],
            ['Mekdes Alemu (@mekdes.inv)', 'mekdes@guansa... · +251913...', 'Inventory Officer · Selected (2)', 'ACTIVE', 'Edit · Reset PW · Disable'],
            ['Hanna Mulugeta (@hanna.pos)', 'hanna@guansa... · +251914...', 'Sales Person · Single: Piassa', 'ACTIVE', 'Edit · Reset PW · Disable'],
          ],
        })}

        <rect x="232" y="404" width="866" height="198" rx="12" fill="#ffffff" stroke="#0787F5" stroke-width="1.4" />
        <text x="252" y="432" font-size="13.5" font-weight="bold" fill="#0787F5">User Management &amp; Branch-Scoped Access Rules</text>
        <text x="252" y="458" font-size="11.5" fill="#000000">1. Branch Access Scope: Default is Single Branch (user accesses &amp; sells in assigned branch only), or Selected / All Branches.</text>
        <text x="252" y="482" font-size="11.5" fill="#000000">2. Create / Edit User: Update role, primary branch, or branch scope; exact previous-to-new change is logged in Audit Logs.</text>
        <text x="252" y="506" font-size="11.5" fill="#000000">3. Super Admin Password Reset: Issue manual or generated temporary password; forces password change on next login.</text>
        <text x="252" y="530" font-size="11.5" fill="#000000">4. Activate / Disable &amp; Export: Suspend/restore user accounts or export user directory as PDF, Excel, CSV, or Print.</text>
      `,
    })
  );

  // 14. Audit Logs
  add(
    'auditLogs',
    'Figure 14: Enterprise Audit Trail — Detailed Before/After Change Descriptions & Device Telemetry',
    appShellSvg({
      activeNav: 'Audit Logs',
      pageTitle: 'Enterprise Audit Trail',
      pageSubtitle: 'Immutable chronological record of every login, OTP check, stock movement, role edit & configuration change',
      topRightButtons: [{label: 'Export Report'}],
      bodySvg: `
        <rect x="232" y="136" width="380" height="34" rx="9" fill="#ffffff" stroke="#0787F5" stroke-width="1.2" />
        <text x="246" y="157" font-size="11" fill="#475569">Search actor, event description, IP, or impacted entity...</text>

        <rect x="626" y="136" width="200" height="34" rx="9" fill="#ffffff" stroke="#0787F5" stroke-width="1.2" />
        <text x="640" y="157" font-size="11" fill="#000000">Module: All Modules</text>

        ${tableSvg({
          x: 232,
          y: 186,
          w: 866,
          cols: [
            {label: 'Timestamp', width: 130},
            {label: 'Actor / User', width: 130},
            {label: 'Module', width: 110},
            {label: 'Exact Action & Before -> After Description', width: 356},
            {label: 'IP / Device', width: 140},
          ],
          rows: [
            ['11-25 09:32', 'Abebe K.', 'Recipes', 'Prepared 10 Cup of Tea at Piassa via Cup of Tea (PRD-4091)', '196.188.x.x · Chrome'],
            ['11-25 09:24', 'Mekdes A.', 'Requisitions', 'Approved & issued 1.0 kg Sugar from Bole Store to Dawit T.', '196.188.x.x · Edge'],
            ['11-25 09:18', 'Dawit T.', 'Sales & POS', 'Recorded Sale INV-2041 (5 Tea, 3 Coffee) -> deducted Products', '196.188.x.x · Mobile'],
            ['11-25 08:55', 'Abebe K.', 'Alerts', 'Marked alert Low Stock Alert: Cane Sugar as read', '196.188.x.x · Chrome'],
          ],
        })}

        <rect x="232" y="404" width="866" height="198" rx="12" fill="#ffffff" stroke="#0787F5" stroke-width="1.4" />
        <text x="252" y="432" font-size="13.5" font-weight="bold" fill="#0787F5">Complete System-Wide Activity Audit Guarantees</text>
        <text x="252" y="458" font-size="11.5" fill="#000000">• Zero Unlogged Actions: Every auth event (login, OTP issued/verified/resent, failed/locked login), purchase, receipt, request, recipe batch, sale, alert read, SMTP/DB test &amp; setting change is logged.</text>
        <text x="252" y="482" font-size="11.5" fill="#000000">• Descriptive Diffs &amp; Telemetry: Records Event ID, Timestamp, Actor, Module, Exact Before-&gt;After Change, IP Address, Device &amp; Browser.</text>
        <text x="252" y="506" font-size="11.5" fill="#000000">• Filtering &amp; Search: Filter by branch, module, action, or keyword across all system events with persistent Page Size pagination.</text>
        <text x="252" y="530" font-size="11.5" fill="#000000">• Compliance Export: Export filtered audit records as PDF, Excel, CSV, or Print for internal and external auditors.</text>
      `,
    })
  );

  // 15. Settings & Theme Studio
  add(
    'settings',
    'Figure 15: System Configuration & Theme Studio — Branches, OTP Policy, SMS Gateway & Theme Colors',
    appShellSvg({
      activeNav: 'Settings',
      pageTitle: 'System Configuration & Theme Studio',
      pageSubtitle: 'Configure company profile, branches, OTP/security policies, SMS gateway, colors, and alert rules',
      topRightButtons: [{label: 'Save Configuration', primary: true}],
      bodySvg: `
        <!-- 5 Config Tabs (Backup Removed) -->
        <rect x="232" y="136" width="690" height="36" rx="10" fill="#ffffff" stroke="#0787F5" stroke-width="1.2" />
        <text x="306" y="158" text-anchor="middle" font-size="11" fill="#000000">Company &amp; Branches</text>
        <text x="444" y="158" text-anchor="middle" font-size="11" fill="#000000">Security &amp; Devices</text>
        <text x="564" y="158" text-anchor="middle" font-size="11" fill="#000000">SMS Gateway</text>
        <rect x="622" y="140" width="132" height="28" rx="7" fill="#0787F5" />
        <text x="688" y="158" text-anchor="middle" font-size="11" font-weight="bold" fill="#ffffff">Color &amp; Theme</text>
        <text x="836" y="158" text-anchor="middle" font-size="11" fill="#000000">Alerts &amp; Rules</text>

        <!-- Theme Studio Card -->
        <rect x="232" y="188" width="424" height="414" rx="12" fill="#ffffff" stroke="#0787F5" stroke-width="1.4" />
        <text x="252" y="216" font-size="14" font-weight="bold" fill="#0787F5">Theme &amp; Brand Palette</text>
        <text x="252" y="242" font-size="11.5" font-weight="bold" fill="#000000">Appearance Mode: Light (White/Black)  |  Dark (Slate/White)</text>
        <rect x="252" y="256" width="180" height="34" rx="8" fill="#0787F5" />
        <text x="342" y="277" text-anchor="middle" font-size="11.5" font-weight="bold" fill="#ffffff">Light Mode Active</text>
        <rect x="442" y="256" width="180" height="34" rx="8" fill="#ffffff" stroke="#0787F5" stroke-width="1.2" />
        <text x="532" y="277" text-anchor="middle" font-size="11.5" fill="#000000">Dark Mode</text>

        <text x="252" y="318" font-size="11.5" font-weight="bold" fill="#000000">Primary Brand &amp; Border Color: #0787F5</text>
        <rect x="252" y="328" width="38" height="28" rx="6" fill="#0787F5" />
        <rect x="300" y="328" width="140" height="28" rx="6" fill="#ffffff" stroke="#0787F5" stroke-width="1.2" />
        <text x="314" y="346" font-size="11" fill="#000000">#0787F5</text>

        <text x="252" y="382" font-size="11.5" font-weight="bold" fill="#000000">Sidebar Background &amp; Text Colors</text>
        <rect x="252" y="392" width="178" height="32" rx="8" fill="#ffffff" stroke="#0787F5" stroke-width="1.2" />
        <text x="264" y="412" font-size="11" fill="#000000">Sidebar BG: #FFFFFF</text>
        <rect x="444" y="392" width="178" height="32" rx="8" fill="#ffffff" stroke="#0787F5" stroke-width="1.2" />
        <text x="456" y="412" font-size="11" fill="#000000">Sidebar Text: #000000</text>

        <text x="252" y="454" font-size="11.5" font-weight="bold" fill="#0787F5">Other Tabs Available in Settings:</text>
        <text x="252" y="476" font-size="11" fill="#000000">• Company &amp; Branches: Edit company info, Add/Edit/Delete Branches</text>
        <text x="252" y="496" font-size="11" fill="#000000">• Security &amp; Devices: OTP ON/OFF, Per-Role OTP Expiry, Lockout &amp; Timeout</text>
        <text x="252" y="516" font-size="11" fill="#000000">• SMS Gateway: Ethiopian SMS provider credentials for OTP alerts</text>
        <text x="252" y="536" font-size="11" fill="#000000">• Alerts &amp; Rules: Stock Health rules, Default Reorder &amp; 7 per-alert toggles</text>

        <!-- Security & Role OTP Panel Preview -->
        <rect x="674" y="188" width="424" height="414" rx="12" fill="#ffffff" stroke="#0787F5" stroke-width="1.4" />
        <text x="694" y="216" font-size="14" font-weight="bold" fill="#0787F5">Security, Session &amp; Per-Role OTP Expiry</text>
        <text x="694" y="244" font-size="11.5" fill="#000000">• Global OTP Verification: Enabled (Dual Email + SMS)</text>
        <text x="694" y="268" font-size="11.5" fill="#000000">• Session Timeout: 30 minutes idle auto-logout</text>
        <text x="694" y="292" font-size="11.5" fill="#000000">• Login Attempt Limit: 5 attempts -&gt; 15 min lockout</text>
        <text x="694" y="316" font-size="11.5" fill="#000000">• JWT Token Expiration: 12 hours</text>

        <line x1="694" y1="336" x2="1078" y2="336" stroke="#0787F5" stroke-width="1" opacity="0.4" />
        <text x="694" y="362" font-size="12.5" font-weight="bold" fill="#0787F5">Per-Role OTP Expiration (Minutes)</text>
        <text x="694" y="390" font-size="11.5" fill="#000000">Super Admin / Admin / Stock Controller:  [ 5 ] min  [Save]</text>
        <text x="694" y="416" font-size="11.5" fill="#000000">Sales Manager / Auditor:                 [ 7 ] min  [Save]</text>
        <text x="694" y="442" font-size="11.5" fill="#000000">Sales Person / Cashier / Viewer:         [ 10 ] min [Save]</text>

        <line x1="694" y1="466" x2="1078" y2="466" stroke="#0787F5" stroke-width="1" opacity="0.4" />
        <text x="694" y="492" font-size="12.5" font-weight="bold" fill="#0787F5">Active Branch &amp; Device Sessions</text>
        <text x="694" y="518" font-size="11" fill="#000000">1. Abebe K. · Chrome / Windows · 196.188.x.x · Active</text>
        <text x="694" y="538" font-size="11" fill="#000000">2. Dawit T. · Mobile PWA / Android · 196.188.x.x · Active</text>
      `,
    })
  );

  return out;
}

if (process.argv[1]?.endsWith('manual-screens.ts')) {
  fs.mkdirSync('/tmp/manual-screens', {recursive: true});
  const screens = buildAllSampleScreenshots();
  for (const [k, v] of Object.entries(screens)) {
    fs.writeFileSync(`/tmp/manual-screens/${k}.png`, v.png);
  }
  console.log(`Generated ${Object.keys(screens).length} sample screenshots.`);
}
