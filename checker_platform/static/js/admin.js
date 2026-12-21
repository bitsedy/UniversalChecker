// CheckerPay Ghana — Admin Operations & Telemetry JS (Extracted from admin.html)
let adminRefreshPaused = false;
let adminRefreshTimer = null;

function adminEscapeHtml(val) {
  if (val === null || val === undefined) return "";
  return String(val)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function showAdminNotice(message, type = "info") {
  if (typeof window.showAppNotice === "function") {
    window.showAppNotice(message, type);
  }
  const el = document.getElementById("admin_notice_banner");
  if (!el) return;
  const styles = {
    success: "background:#f0fdf4;border:1px solid #86efac;color:#166534;",
    error: "background:#fef2f2;border:1px solid #fecaca;color:#b91c1c;",
    info: "background:#eff6ff;border:1px solid #bfdbfe;color:#1e40af;",
    warning: "background:#fffbeb;border:1px solid #fde68a;color:#92400e;",
  };
  el.setAttribute("style", `display:block;padding:0.85rem 1rem;border-radius:var(--radius-md);margin-bottom:1.25rem;font-size:0.875rem;font-weight:700;${styles[type] || styles.info}`);
  el.textContent = message;
  el.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function handleAdminAuthExpired() {
  if (adminRefreshPaused) return;
  adminRefreshPaused = true;
  if (adminRefreshTimer) {
    clearInterval(adminRefreshTimer);
    adminRefreshTimer = null;
  }
  showAdminNotice("Your admin session expired. Auto-refresh is paused — please sign in again.", "warning");
}

function maskPhoneDisplay(phone) {
  const s = String(phone || "").trim();
  if (s.length <= 4) return s ? "••••" : "—";
  return s.slice(0, 3) + "••••" + s.slice(-3);
}

function renderRecentTransactions(orders) {
  const tbody = document.getElementById("recent_orders_tbody");
  if (!tbody) return;
  const list = Array.isArray(orders) ? orders : [];
  if (list.length === 0) {
    tbody.innerHTML = '<tr><td colspan="5" class="admin-empty-state"><img src="/static/img/illustrations/admin-no-orders.svg?v=2026.20" alt="" width="96" height="67"><div>No orders recorded yet.</div></td></tr>';
    return;
  }
  tbody.innerHTML = list.slice(0, 10).map(o => {
    const status = String(o.payment_status || "PENDING").toUpperCase();
    const badgeStyle = status === "PAID"
      ? "background:#f0fdf4;color:#047857;border:1px solid #86efac;"
      : (status === "PENDING"
        ? "background:#fffbeb;color:#b45309;border:1px solid #fde68a;"
        : "background:#fef2f2;color:#b91c1c;border:1px solid #fecaca;");
    return `
      <tr style="border-bottom:1px solid var(--border-subtle);">
        <td style="padding:8px 10px;font-family:var(--font-mono);font-size:0.75rem;color:var(--text-main);">${adminEscapeHtml(o.order_reference || "")}</td>
        <td style="padding:8px 10px;font-weight:700;">${adminEscapeHtml(o.category || "")}</td>
        <td style="padding:8px 10px;font-family:var(--font-mono);font-size:0.75rem;color:var(--text-muted);">${adminEscapeHtml(maskPhoneDisplay(o.customer_phone))}</td>
        <td style="padding:8px 10px;font-family:var(--font-mono);font-weight:700;text-align:right;">GH\u20B5 ${Number(o.total_amount || 0).toFixed(2)}</td>
        <td style="padding:8px 10px;text-align:right;"><span style="padding:2px 7px;border-radius:4px;font-size:0.7rem;font-weight:800;${badgeStyle}">${adminEscapeHtml(status)}</span></td>
      </tr>
    `;
  }).join("");
}

let currentWindow = "7d";
let charts = {};
const initialAnalytics = JSON.parse(document.getElementById("initial_analytics_data").textContent || "{}");

// Tab switching (with proper aria-selected + active class toggle)
function switchAdminTab(tabName) {
  const tabs = ["analytics", "inventory", "scraper", "settings"];
  tabs.forEach(t => {
    const btn = document.getElementById(`tab_btn_${t}`);
    const content = document.getElementById(`tab_content_${t}`);
    if (btn) {
      const isActive = (t === tabName);
      btn.setAttribute("aria-selected", isActive ? "true" : "false");
      btn.classList.toggle("active", isActive);
    }
    if (content) {
      content.style.display = (t === tabName) ? "block" : "none";
    }
  });

  // Trigger chart resize when switching back to analytics
  if (tabName === "analytics") {
    Object.values(charts).forEach(c => {
      try { c.resize(); } catch (e) {}
    });
  }
}

function updateModeSelection(mode) {
  const lDemo = document.getElementById("label_mode_demo");
  const lBatch = document.getElementById("label_mode_batch");
  if (lDemo) {
    lDemo.classList.toggle("active-mode", mode === "DEMO_GENERATE");
    lDemo.style.borderColor = (mode === "DEMO_GENERATE") ? "var(--ghana-gold)" : "var(--border-subtle)";
  }
  if (lBatch) {
    lBatch.classList.toggle("active-mode", mode === "BATCH");
    lBatch.style.borderColor = (mode === "BATCH") ? "var(--ghana-gold)" : "var(--border-subtle)";
  }
}

async function saveInventoryModeOnly() {
  const btn = document.getElementById("btn_save_mode");
  const selectedMode = document.querySelector('input[name="cfg_inventory_mode"]:checked')?.value || "BATCH";
  btn.innerText = "Saving...";
  btn.disabled = true;

  const saveBtn = document.getElementById("btn_save_settings");
  const origSaveText = saveBtn ? saveBtn.innerText : "";
  if (saveBtn) {
    saveBtn.disabled = true;
    saveBtn.innerText = "Saving...";
  }
  try {
    const res = await fetch("/api/admin/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ inventory_mode: selectedMode })
    });
    const data = await res.json();
    if (res.ok && data.success) {
      showAdminNotice(`Inventory Mode updated to ${selectedMode === 'DEMO_GENERATE' ? 'Dynamic Demo Generator' : 'Strict Wholesale Batch'}.`, 'success');
      window.location.reload();
    } else {
      showAdminNotice("Error: " + (data.message || "Failed to update mode"), "error");
    }
  } catch (err) {
    showAdminNotice("Network error: " + err.message, "error");
  } finally {
    btn.innerText = "Save Inventory Mode Setting";
    btn.disabled = false;
  }
}

// ============================================================================
// VISUAL CHART.JS RENDERING ENGINE
// ============================================================================

function initAllCharts(data) {
  if (typeof Chart === "undefined") {
    console.warn("Chart.js failed to load from CDN. Rendering fallback.");
    return;
  }

  // Global Chart.js Light Mode Defaults
  Chart.defaults.color = "#64748b";
  Chart.defaults.borderColor = "rgba(0, 0, 0, 0.06)";
  Chart.defaults.font.family = "'Inter', -apple-system, sans-serif";

  // 1. Revenue & Order Velocity Timeline (CheckerPay Palette)
  const ctxTimeline = document.getElementById("chart_revenue_timeline")?.getContext("2d");
  if (ctxTimeline) {
    const revGradient = ctxTimeline.createLinearGradient(0, 0, 0, 260);
    revGradient.addColorStop(0, "rgba(15, 118, 110, 0.24)");
    revGradient.addColorStop(1, "rgba(15, 118, 110, 0.0)");

    charts.timeline = new Chart(ctxTimeline, {
      type: "line",
      data: {
        labels: data.financials.timeline.labels,
        datasets: [
          {
            label: "Revenue (GH₵)",
            data: data.financials.timeline.revenues,
            borderColor: "#0F766E",
            backgroundColor: revGradient,
            borderWidth: 2.5,
            fill: true,
            tension: 0.32,
            yAxisID: "y"
          },
          {
            label: "Paid Orders",
            data: data.financials.timeline.orders,
            borderColor: "#D97706",
            backgroundColor: "rgba(217, 119, 6, 0.22)",
            borderWidth: 1.5,
            type: "bar",
            borderRadius: 4,
            yAxisID: "y1"
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: "index", intersect: false },
        scales: {
          y: {
            type: "linear",
            display: true,
            position: "left",
            ticks: { callback: v => "GH₵ " + v }
          },
          y1: {
            type: "linear",
            display: true,
            position: "right",
            grid: { drawOnChartArea: false },
            ticks: { precision: 0 }
          }
        }
      }
    });
  }

  // 2. Examination Portal Share (Doughnut)
  const ctxCategory = document.getElementById("chart_category_doughnut")?.getContext("2d");
  if (ctxCategory) {
    const catLabels = data.financials.revenue_by_category.map(c => c.category);
    const catRevenues = data.financials.revenue_by_category.map(c => c.revenue);
    charts.category = new Chart(ctxCategory, {
      type: "doughnut",
      data: {
        labels: catLabels,
        datasets: [{
          data: catRevenues,
          backgroundColor: ["#0F766E", "#0A0F1D", "#D97706"],
          borderWidth: 0
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: "68%",
        plugins: {
          legend: { position: "bottom", labels: { boxWidth: 12, padding: 12 } },
          tooltip: {
            callbacks: {
              label: ctx => ` ${ctx.label}: GH₵ ${ctx.raw.toFixed(2)}`
            }
          }
        }
      }
    });
  }

  // 3. Category Inventory Levels (Stacked Bar)
  const ctxInventory = document.getElementById("chart_inventory_bars")?.getContext("2d");
  if (ctxInventory) {
    const invLabels = data.inventory.categories.map(c => c.category);
    const unsoldData = data.inventory.categories.map(c => c.unsold);
    const reservedData = data.inventory.categories.map(c => c.reserved);
    const soldData = data.inventory.categories.map(c => c.sold);

    charts.inventory = new Chart(ctxInventory, {
      type: "bar",
      data: {
        labels: invLabels,
        datasets: [
          { label: "Available", data: unsoldData, backgroundColor: "#0F766E", borderRadius: 4 },
          { label: "In Checkout", data: reservedData, backgroundColor: "#D97706", borderRadius: 4 },
          { label: "Fulfilled", data: soldData, backgroundColor: "#64748B", borderRadius: 4 }
        ]
      },
      options: {
        indexAxis: "y",
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          x: { stacked: true },
          y: { stacked: true }
        },
        plugins: {
          legend: { position: "top", labels: { boxWidth: 10, padding: 10 } }
        }
      }
    });
  }

  // 4. Order Conversion Funnel (Live Operational Telemetry)
  const ctxFunnel = document.getElementById("chart_order_funnel")?.getContext("2d");
  if (ctxFunnel) {
    const fOrders = data.financials || {};
    const paidOrders = Number(fOrders.paid_orders || 0);
    const totalOrders = Number(fOrders.total_orders || 0);
    const pendingOrders = Number(fOrders.pending_orders || Math.max(0, totalOrders - paidOrders));
    const failedOrders = Math.max(0, totalOrders - paidOrders - pendingOrders);

    charts.funnel = new Chart(ctxFunnel, {
      type: "bar",
      data: {
        labels: ["Total Initiated", "Paid & Delivered", "Pending", "Failed / Expired"],
        datasets: [{
          label: "Orders",
          data: [totalOrders, paidOrders, pendingOrders, failedOrders],
          backgroundColor: ["#0f766e", "#047857", "#b45309", "#b91c1c"],
          borderRadius: 6
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          y: { beginAtZero: true, ticks: { precision: 0 } }
        }
      }
    });
  }

  // 5. Payment Telco Channels (Doughnut / Polar)
  const ctxPayment = document.getElementById("chart_payment_channels")?.getContext("2d");
  if (ctxPayment) {
    const pLabels = data.financials.payment_methods.map(p => p.label);
    const pCounts = data.financials.payment_methods.map(p => p.count);

    charts.payment = new Chart(ctxPayment, {
      type: "doughnut",
      data: {
        labels: pLabels.length > 0 ? pLabels : ["No Paid Orders Yet"],
        datasets: [{
          data: pCounts.length > 0 ? pCounts : [1],
          backgroundColor: pCounts.length > 0 ? ["#EAB308", "#B91C1C", "#0369A1", "#0F766E", "#475569"] : ["#CBD5E1"],
          borderWidth: 0
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: "60%",
        plugins: {
          legend: { position: "bottom", labels: { boxWidth: 10, padding: 8 } }
        }
      }
    });
  }
  // 6. Recent Transactions Table rendered from #initial_recent_orders
  const _recEl = document.getElementById('initial_recent_orders');
  if (_recEl) { try { renderRecentTransactions(JSON.parse(_recEl.textContent || '[]')); } catch (e) {} }
}

function updateChartsData(data) {
  // Update KPI Tiles
  document.getElementById("kpi_revenue").innerText = `GH₵ ${data.financials.window_revenue.toFixed(2)}`;
  document.getElementById("kpi_aov").innerText = `GH₵ ${data.financials.average_order_value.toFixed(2)}`;
  document.getElementById("kpi_orders").innerText = data.financials.window_orders;
  document.getElementById("kpi_conversion").innerText = `${data.financials.conversion_rate_pct}%`;
  document.getElementById("kpi_unsold").innerText = data.inventory.total_unsold;
  document.getElementById("kpi_stock_pct").innerText = `${data.inventory.overall_availability_pct}%`;
  const _advEl = document.getElementById("kpi_advisory"); if (_advEl) _advEl.innerText = "Zero-Retention";
  const _schEl = document.getElementById("kpi_schol_count"); if (_schEl) _schEl.innerText = "Act 843 Active";
  document.getElementById("kpi_blocks").innerText = data.security.total_blocks;

  // 1. Update Timeline
  if (charts.timeline) {
    charts.timeline.data.labels = data.financials.timeline.labels;
    charts.timeline.data.datasets[0].data = data.financials.timeline.revenues;
    charts.timeline.data.datasets[1].data = data.financials.timeline.orders;
    charts.timeline.update();
  }

  // 2. Update Category Share
  if (charts.category) {
    charts.category.data.labels = data.financials.revenue_by_category.map(c => c.category);
    charts.category.data.datasets[0].data = data.financials.revenue_by_category.map(c => c.revenue);
    charts.category.update();
  }

  // 3. Update Inventory Bars
  if (charts.inventory) {
    charts.inventory.data.labels = data.inventory.categories.map(c => c.category);
    charts.inventory.data.datasets[0].data = data.inventory.categories.map(c => c.unsold);
    charts.inventory.data.datasets[1].data = data.inventory.categories.map(c => c.reserved);
    charts.inventory.data.datasets[2].data = data.inventory.categories.map(c => c.sold);
    charts.inventory.update();
  }

  // 4. Update Order Conversion Funnel
  if (charts.funnel && data.financials) {
    const f = data.financials;
    const tot = Number(f.total_orders || 0);
    const paid = Number(f.paid_orders || 0);
    const pend = Number(f.pending_orders || Math.max(0, tot - paid));
    charts.funnel.data.datasets[0].data = [tot, paid, pend, Math.max(0, tot - paid - pend)];
    charts.funnel.update();
  }

  // 5. Update Payment Channels
  if (charts.payment) {
    const pLabels = data.financials.payment_methods.map(p => p.label);
    const pCounts = data.financials.payment_methods.map(p => p.count);
    charts.payment.data.labels = pLabels.length > 0 ? pLabels : ["No Paid Orders Yet"];
    charts.payment.data.datasets[0].data = pCounts.length > 0 ? pCounts : [1];
    charts.payment.data.datasets[0].backgroundColor = pCounts.length > 0 ? ["#eab308", "#ef4444", "#3b82f6", "#10b981", "#8b5cf6"] : ["#cbd5e1"];
    charts.payment.update();
  }
}

async function changeAnalyticsWindow(win) {
  currentWindow = win;
  ["24h", "7d", "30d", "all"].forEach(w => {
    const btn = document.getElementById(`btn_win_${w}`);
    if (btn) {
      if (w === win) btn.classList.add("active");
      else btn.classList.remove("active");
    }
  });

  await refreshAnalytics(false);
}

async function refreshAnalytics(isManual = false) {
  const btn = document.getElementById("btn_telemetry_refresh");
  const timeLabel = document.getElementById("telemetry_last_updated");
  if (btn && isManual) {
    btn.innerHTML = "Refreshing...";
    btn.disabled = true;
  }

  if (adminRefreshPaused) return;
  try {
    const res = await fetch(`/api/admin/analytics?window=${currentWindow}`);
    if (res.status === 401 || res.status === 403) {
      handleAdminAuthExpired();
      return;
    }
    const data = await res.json();
    if (res.ok && data.success) {
      updateChartsData(data);
      if (timeLabel) {
        const d = new Date();
        timeLabel.innerText = `Updated at ${d.toLocaleTimeString()}`;
      }
    }
  } catch (err) {
    console.error("Failed to refresh telemetry:", err);
  } finally {
    if (btn && isManual) {
      btn.innerHTML = "Refresh Telemetry";
      btn.disabled = false;
    }
  }
}

// Background auto-refresh every 30 seconds
adminRefreshTimer = setInterval(() => {
  if (adminRefreshPaused) return;
  const analyticsTab = document.getElementById("tab_content_analytics");
  if (analyticsTab && analyticsTab.style.display !== "none") {
    refreshAnalytics(false);
  }
}, 30000);

// Initialize charts on DOM ready
document.addEventListener("DOMContentLoaded", () => {
  initAllCharts(initialAnalytics);
});

// Existing functions for Batch, Settings and Scraper
async function handleGenerateDemoBatch(e) {
  e.preventDefault();
  const cat = document.getElementById("gen_category").value;
  const count = parseInt(document.getElementById("gen_count").value, 10);
  const btn = document.getElementById("btn_gen_demo");

  btn.innerText = "Generating...";
  btn.disabled = true;

  try {
    const res = await fetch("/api/admin/inventory/generate-demo", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ category: cat, count: count })
    });
    const data = await res.json();
    if (res.ok && data.success) {
      showAdminNotice(`Inserted ${data.total_inserted} test vouchers into database.`, 'success');
      window.location.reload();
    } else {
      showAdminNotice("Error: " + (data.message || "Failed to generate vouchers."), "error");
    }
  } catch (err) {
    showAdminNotice("Network error: " + err.message, "error");
  } finally {
    btn.innerText = "Inject Batch into Database";
    btn.disabled = false;
  }
}

async function handleBulkImport(e) {
  e.preventDefault();
  const category = document.getElementById("import_category").value;
  const rawData = document.getElementById("import_data").value;
  const btn = document.getElementById("btn_import");

  const errBoxInit = document.getElementById("bulk_import_errors"); if (errBoxInit) { errBoxInit.style.display = "none"; errBoxInit.innerHTML = ""; }
  btn.innerText = "Importing...";
  btn.disabled = true;

  try {
    const res = await fetch("/api/admin/inventory/bulk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ category, raw_data: rawData })
    });
    const data = await res.json();
    if (res.ok && data.success) {
      showAdminNotice(`Inserted ${data.inserted} new vouchers (${data.duplicates} duplicates skipped).`, 'success');
      window.location.reload();
    } else {
      {
        const errBox = document.getElementById("bulk_import_errors");
        const msg = data.message || data.detail || "Failed to import vouchers.";
        if (errBox) {
          const rows = Array.isArray(data.malformed_rows) ? data.malformed_rows : [];
          errBox.innerHTML = `<strong>${adminEscapeHtml(msg)}</strong>` + (rows.length ? `<ul style="margin:6px 0 0 18px;">${rows.map(r => `<li>${adminEscapeHtml(r)}</li>`).join("")}</ul>` : "");
          errBox.style.display = "block";
        }
        showAdminNotice("Import error: " + msg, "error");
      }
    }
  } catch (err) {
    showAdminNotice("Network error: " + err.message, "error");
  } finally {
    btn.innerText = "Load Batch Into Inventory";
    btn.disabled = false;
  }
}

async function handleSaveSettings(e) {
  e.preventDefault();
  const settings = {
    price_WASSCE: document.getElementById("cfg_price_WASSCE").value,
    price_BECE: document.getElementById("cfg_price_BECE").value,
    price_CSSPS: document.getElementById("cfg_price_CSSPS").value,
    sms_sender_id: document.getElementById("cfg_sms_sender_id").value,
    paystack_public_key: document.getElementById("cfg_paystack_public_key").value
  };

  const secretKey = document.getElementById("cfg_paystack_secret_key")?.value?.trim();
  if (secretKey) settings.paystack_secret_key = secretKey;

  const adminUser = document.getElementById("cfg_admin_username")?.value?.trim();
  const adminPass = document.getElementById("cfg_admin_password")?.value?.trim();
  if (adminUser) {
    if (adminUser.length < 3) {
      showAdminNotice("Admin username must be at least 3 characters long.", "error");
      return;
    }
    settings.admin_username = adminUser;
  }
  if (adminPass) {
    if (adminPass.length < 8) {
      showAdminNotice("Admin password must be at least 8 characters long.", "error");
      return;
    }
    settings.admin_password = adminPass;
  }

  const gateKey = document.getElementById("cfg_admin_gate_key")?.value?.trim();
  if (gateKey && !gateKey.startsWith("••••")) settings.admin_gate_key = gateKey;
  const allowedIps = document.getElementById("cfg_admin_allowed_ips")?.value?.trim();
  if (allowedIps !== undefined) settings.admin_allowed_ips = allowedIps;

  const arkeselKey = document.getElementById("cfg_arkesel_api_key")?.value?.trim();
  if (arkeselKey !== undefined && arkeselKey !== "" && !arkeselKey.startsWith("••••")) settings.arkesel_api_key = arkeselKey;
  const mnotifyKey = document.getElementById("cfg_mnotify_api_key")?.value?.trim();
  if (mnotifyKey !== undefined && mnotifyKey !== "" && !mnotifyKey.startsWith("••••")) settings.mnotify_api_key = mnotifyKey;
  const supportPhone = document.getElementById("cfg_support_phone")?.value?.trim();
  if (supportPhone !== undefined) settings.support_phone = supportPhone;
  const supportWhatsapp = document.getElementById("cfg_support_whatsapp")?.value?.trim();
  if (supportWhatsapp !== undefined) settings.support_whatsapp = supportWhatsapp;

  const saveBtn = document.getElementById("btn_save_settings");
  const origSaveText = saveBtn ? saveBtn.innerText : "";
  if (saveBtn) {
    saveBtn.disabled = true;
    saveBtn.innerText = "Saving...";
  }
  try {
    const res = await fetch("/api/admin/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(settings)
    });
    const data = await res.json();
    if (res.ok && data.success) {
      showAdminNotice("Settings and credentials updated successfully!", "success");
      window.location.reload();
    } else {
      showAdminNotice("Error: " + (data.message || "Failed to update settings."), "error");
    }
  } catch (err) {
    showAdminNotice("Network error: " + err.message, "error");
  } finally {
    if (saveBtn) {
      saveBtn.disabled = false;
      saveBtn.innerText = origSaveText || "Save Configuration & Security Settings";
    }
  }
}

async function triggerLiveScrape() {
  const btn = document.getElementById("btn_sync_scraper");
  const logBox = document.getElementById("scrape_log_box");
  btn.innerHTML = "Scraping Admissions Portals...";
  btn.disabled = true;
  logBox.style.display = "block";
  logBox.innerText = "Connecting to Ghanaian university admissions gateways (UG, KNUST, UCC, UPSA, ATU, CSSPS)...";

  try {
    const res = await fetch("/api/admin/scraper/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" }
    });
    const data = await res.json();
    if (res.ok && data.success) {
      const summary = data.summary;
      const metrics = data.metrics;
      document.getElementById("stat_total_programmes").innerText = metrics.total_programmes;
      document.getElementById("stat_open_admissions").innerText = metrics.open_admissions;
      document.getElementById("stat_institutions").innerText = metrics.institutions_tracked;
      
      let lines = `Scrape completed in ${summary.duration_seconds}s.\n`;
      lines += `Probed: ${summary.institutions_probed} institutions | Active Benchmarks: ${summary.total_programmes_indexed}\n`;
      for (const [code, info] of Object.entries(summary.details || {})) {
        lines += `• [${code}] ${info.target_url}: ${info.status} (${info.latency_ms}ms) -> ${info.notes}\n`;
      }
      logBox.innerText = lines;
      showAdminNotice(`Scraper sync completed: ${summary.total_programmes_indexed} programmes verified.`, 'success');
      refreshAnalytics(false);
    } else {
      logBox.innerText = "Error: " + (data.message || "Scraper failed.");
      showAdminNotice("Scraper error: " + (data.message || "Failed"), "error");
    }
  } catch (err) {
    logBox.innerText = "Network failure: " + err.message;
    showAdminNotice("Network error during scrape: " + err.message, "error");
  } finally {
    btn.innerHTML = "Trigger Live Scrape &amp; Sync Now";
    btn.disabled = false;
  }
}