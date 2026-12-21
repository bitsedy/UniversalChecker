let currentExamTab = "BECE";
let allExplorerBenchmarks = [];
let explorerLoaded = false;
const _bootstrapEl = document.getElementById("advisor_bootstrap");
const _bootstrapData = _bootstrapEl ? JSON.parse(_bootstrapEl.textContent || "{}") : {};
const BECE_CORE_NAMES = _bootstrapData.bece_cores || [];
const BECE_ELECT_NAMES = _bootstrapData.bece_electives || [];
const ADVISORY_PRICES = _bootstrapData.advisory_prices || { TIER_BASIC: 6.0, TIER_DECOY: 12.0, TIER_HERO: 15.0 };
const ADVISORY_TIER_LABELS = {
  TIER_BASIC: "Standard School Match",
  TIER_DECOY: "Detailed Admission Chances",
  TIER_HERO: "Full Placement Report"
};

let advisoryPoller = null;
let advisoryIsPolling = false;
let activeAdvisoryOrderData = null;
let advisoryOtpCountdown = 30;
let advisoryOtpInterval = null;
let explorerBypassConsent = false;

function escapeHtml(val) {
  if (val === null || val === undefined) return "";
  return String(val)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function updateAttestationHashes(hashText) {
  const topEl = document.getElementById("res_attestation_hash_top");
  const footEl = document.getElementById("res_attestation_hash_footer");
  if (topEl) topEl.innerText = hashText;
  if (footEl) footEl.innerText = hashText;
}

function setAdvisoryModalError(msg) {
  const el = document.getElementById("advisory_checkout_error");
  if (!el) return;
  if (!msg) {
    el.textContent = "";
    el.style.display = "none";
  } else {
    el.textContent = msg;
    el.style.display = "block";
  }
}

function stopAdvisoryPolling() {
  advisoryIsPolling = false;
  if (advisoryPoller) {
    clearInterval(advisoryPoller);
    advisoryPoller = null;
  }
}

function formatGhs(amount) {
  const num = Number(amount || 0);
  return `GH\u20B5 ${num.toFixed(2)}`;
}
const WASSCE_VALS = {
  "A1": 1, "B2": 2, "B3": 3, "C4": 4, "C5": 5, "C6": 6, "D7": 7, "E8": 8, "F9": 9
};
let selectedPaymentNet = "MTN_MOMO";
let selectedAdvisoryTier = "TIER_HERO";
let activeUnlockCode = null;
let activeAdvisoryTier = "FREE";

function toggleConsent() {
  const isChecked = document.getElementById("consent_checkbox").checked;
  const overlay = document.getElementById("consent_overlay_msg");
  const panel = document.getElementById("advisor_main_panel");
  if (isChecked) {
    overlay.style.display = "none";
    panel.style.display = "block";
    calculateLiveBeceAggregate();
    calculateLiveWassceAggregate();
  } else {
    overlay.style.display = "block";
    panel.style.display = "none";
    document.getElementById("results_section").style.display = "none";
  }
}

function openExplorerDirectly() {
  explorerBypassConsent = true;
  const overlay = document.getElementById("consent_overlay_msg");
  const panel = document.getElementById("advisor_main_panel");
  if (overlay) overlay.style.display = "none";
  if (panel) panel.style.display = "block";
  switchExamTab("EXPLORER");
}

function switchExamTab(tab) {
  currentExamTab = tab;
  const btnBece = document.getElementById("tab_bece");
  const btnWassce = document.getElementById("tab_wassce");
  const btnExplorer = document.getElementById("tab_explorer");
  const formBece = document.getElementById("form_bece_container");
  const formWassce = document.getElementById("form_wassce_container");
  const formExplorer = document.getElementById("form_explorer_container");
  const results = document.getElementById("results_section");
  if (results) results.style.display = "none";

  [btnBece, btnWassce, btnExplorer].forEach(b => {
    if (b) {
      b.style.color = "var(--text-muted)";
      b.style.borderBottom = "3px solid transparent";
      b.setAttribute("aria-selected", "false");
    }
  });

  const consentChecked = !!(document.getElementById("consent_checkbox") && document.getElementById("consent_checkbox").checked);
  const overlayBox = document.getElementById("consent_overlay_msg");
  if (tab !== "EXPLORER" && !consentChecked) {
    if (formBece) formBece.style.display = "none";
    if (formWassce) formWassce.style.display = "none";
    if (formExplorer) formExplorer.style.display = "none";
    if (overlayBox) overlayBox.style.display = "block";
  } else if (overlayBox) {
    overlayBox.style.display = "none";
  }

  if (formBece) formBece.style.display = "none";
  if (formWassce) formWassce.style.display = "none";
  if (formExplorer) formExplorer.style.display = "none";

  if (tab === "BECE") {
    if (btnBece) {
      btnBece.style.color = "var(--brand-emerald)";
      btnBece.style.borderBottom = "3px solid var(--brand-emerald)";
    btnBece.setAttribute("aria-selected", "true");
    }
    if (formBece) formBece.style.display = consentChecked ? "block" : "none";
  } else if (tab === "WASSCE") {
    if (btnWassce) {
      btnWassce.style.color = "var(--brand-emerald)";
      btnWassce.style.borderBottom = "3px solid var(--brand-emerald)";
    btnWassce.setAttribute("aria-selected", "true");
    }
    if (formWassce) formWassce.style.display = consentChecked ? "block" : "none";
  } else if (tab === "EXPLORER") {
    if (btnExplorer) {
      btnExplorer.style.color = "var(--brand-emerald)";
      btnExplorer.style.borderBottom = "3px solid var(--brand-emerald)";
    btnExplorer.setAttribute("aria-selected", "true");
    }
    if (formExplorer) formExplorer.style.display = "block";
    if (!explorerLoaded) {
      loadExplorerAdmissions();
    }
  }
}

function renderExplorerSkeleton() {
  const grid = document.getElementById("explorer_cards_grid");
  if (!grid) return;
  const empty = document.getElementById("explorer_empty_state");
  if (empty) empty.style.display = "none";
  grid.style.display = "grid";
  grid.innerHTML = Array(6).fill(0).map(() => `
<div style="background: #ffffff; border: 1px solid var(--border-subtle); border-radius: var(--radius-md); padding: 1.25rem; display: flex; flex-direction: column; justify-content: space-between; box-shadow: var(--shadow-sm); min-height: 220px;">
  <div>
    <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; margin-bottom: 0.75rem;">
      <span class="skeleton skeleton-line skeleton-w-30" style="height: 12px; margin: 0;"></span>
      <span class="skeleton skeleton-badge" style="width: 70px; height: 18px;"></span>
    </div>
    <div class="skeleton skeleton-title skeleton-w-85" style="height: 20px; margin-bottom: 6px;"></div>
    <div class="skeleton skeleton-line skeleton-w-50" style="height: 12px; margin-bottom: 0.85rem;"></div>
    <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 0.85rem;">
      <span class="skeleton skeleton-badge" style="width: 105px; height: 22px;"></span>
      <span class="skeleton skeleton-badge" style="width: 120px; height: 22px;"></span>
    </div>
    <div style="background: #f8fafc; border-left: 2px solid var(--border-gold); padding: 0.5rem 0.75rem; border-radius: 0 4px 4px 0; margin-bottom: 0.85rem;">
      <div class="skeleton skeleton-line skeleton-w-75" style="height: 10px; margin: 0;"></div>
    </div>
  </div>
  <div style="border-top: 1px solid var(--border-subtle); padding-top: 0.75rem; display: flex; justify-content: space-between; align-items: center;">
    <div style="flex: 1;">
      <div class="skeleton skeleton-line" style="width: 100px; height: 10px; margin-bottom: 4px;"></div>
      <div class="skeleton skeleton-line" style="width: 80px; height: 10px; margin: 0;"></div>
    </div>
    <div class="skeleton skeleton-btn" style="width: 70px; height: 28px; border-radius: var(--radius-sm); margin: 0;"></div>
  </div>
</div>
  `).join("");
}

async function loadExplorerAdmissions(forceReload = false) {
  const badge = document.getElementById("explorer_count_badge");
  if (badge) badge.innerText = "Synchronizing live benchmarks from database...";
  renderExplorerSkeleton();
  if (window.SystemLoader) window.SystemLoader.start();

  try {
    const res = await fetch("/api/admissions/live?limit=300");
    const data = await res.json();
    if (res.ok && data.success) {
      allExplorerBenchmarks = data.benchmarks || [];
      explorerLoaded = true;
      filterExplorer();
    } else {
      if (badge) badge.innerText = "Error loading admission benchmarks.";
    }
  } catch (err) {
    if (badge) badge.innerText = "Network error loading benchmarks: " + err.message;
  } finally {
    if (window.SystemLoader) window.SystemLoader.done();
  }
}

function filterExplorer() {
  const query = (document.getElementById("explorer_search_input")?.value || "").toLowerCase().trim();
  const typeFilter = document.getElementById("explorer_type_filter")?.value || "ALL";
  const facultyFilter = document.getElementById("explorer_faculty_filter")?.value || "ALL";
  const grid = document.getElementById("explorer_cards_grid");
  const empty = document.getElementById("explorer_empty_state");
  const badge = document.getElementById("explorer_count_badge");

  const filtered = allExplorerBenchmarks.filter(item => {
    if (typeFilter !== "ALL" && item.institution_type !== typeFilter) {
      return false;
    }
    if (facultyFilter !== "ALL" && item.faculty_category !== facultyFilter) {
      return false;
    }
    if (query) {
      const targetStr = `${item.programme_name} ${item.institution_name} ${item.institution_code} ${item.faculty_category} ${item.mandatory_requirements}`.toLowerCase();
      if (!targetStr.includes(query)) {
        return false;
      }
    }
    return true;
  });

  if (badge) {
    badge.innerText = `Showing ${filtered.length} of ${allExplorerBenchmarks.length} accredited programmes across Ghana`;
  }

  if (!grid) return;

  if (filtered.length === 0) {
    grid.innerHTML = "";
    if (empty) empty.style.display = "block";
    return;
  }

  if (empty) empty.style.display = "none";
  grid.innerHTML = filtered.map(row => {
    let statusClass = row.admission_status.includes("OPEN")
      ? "background: #f0fdf4; color: #047857; border: 1px solid #86efac;"
      : "background: #fffbeb; color: #b45309; border: 1px solid #fde68a;";

    let typeLabel = row.institution_type === "PUBLIC_DEGREE" ? "Traditional University" :
      (row.institution_type === "TECHNICAL_UNIVERSITY" ? "Technical University" :
        (row.institution_type === "COLLEGE_OF_EDUCATION" ? "College of Education" :
          (row.institution_type === "NURSING_COLLEGE" ? "Nursing College" : "SHS Placement")));

    let voucherDisplay = Number(row.voucher_cost_ghs) > 0
      ? `GH₵ ${Number(row.voucher_cost_ghs).toFixed(2)}`
      : "Free / Standard";

    return `
  <div style="background: #ffffff; border: 1px solid var(--border-subtle); border-radius: var(--radius-md); padding: 1.25rem; display: flex; flex-direction: column; justify-content: space-between; box-shadow: var(--shadow-sm); transition: transform 0.2s, border-color 0.2s;">
    <div>
      <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; margin-bottom: 0.5rem;">
        <span style="font-size: 0.7rem; font-weight: 700; color: var(--text-dim); text-transform: uppercase; letter-spacing: 0.05em;">${typeLabel}</span>
        <span style="font-size: 0.7rem; font-weight: 800; padding: 2px 7px; border-radius: 4px; ${statusClass}">${row.admission_status}</span>
      </div>

      <h4 style="font-size: 1.025rem; font-weight: 800; color: var(--text-main); margin: 0 0 4px 0; line-height: 1.3;">
        ${row.programme_name}
      </h4>
      <div style="font-size: 0.8rem; color: var(--text-dim); margin-bottom: 0.75rem;">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="display:inline-block; vertical-align:-1px; margin-right:4px;"><path d="M3 21h18M3 10h18M5 6l7-3 7 3M4 10v11M20 10v11M8 14v3M12 14v3M16 14v3"></path></svg>${row.institution_name} <strong style="color: var(--ghana-gold);">(${row.institution_code})</strong>
      </div>

      <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 0.75rem; flex-wrap: wrap;">
        <span style="background: #fffbeb; border: 1px solid #fde68a; color: #b45309; font-weight: 900; font-size: 0.8rem; padding: 3px 8px; border-radius: 4px;">
          Cut-Off: Aggregate ${row.cutoff_aggregate}
        </span>
        <span style="background: #f1f5f9; color: var(--text-muted); font-size: 0.75rem; padding: 3px 8px; border-radius: 4px;">
          ${row.faculty_category}
        </span>
      </div>

      <div style="background: #f8fafc; border-left: 2px solid var(--border-gold); padding: 0.5rem 0.75rem; border-radius: 0 4px 4px 0; margin-bottom: 0.85rem; font-size: 0.75rem; color: var(--text-muted); line-height: 1.4;">
        <strong style="color: var(--text-main);">Criteria:</strong> ${escapeHtml(row.mandatory_requirements)}
      </div>
    </div>

    <div style="border-top: 1px solid var(--border-subtle); padding-top: 0.75rem; margin-top: 0.5rem; display: flex; justify-content: space-between; align-items: center; font-size: 0.75rem; flex-wrap: wrap; gap: 8px;">
      <div>
        <div style="color: var(--text-dim);">Deadline: <strong style="color: var(--text-main);">${row.application_deadline}</strong></div>
        <div style="color: var(--text-dim); margin-top: 2px;">Voucher: <strong style="color: var(--text-main);">${voucherDisplay}</strong></div>
      </div>
      <a href="${row.portal_url}" target="_blank" rel="noopener noreferrer" class="btn-lookup" style="padding: 0.35rem 0.75rem; font-size: 0.75rem; text-decoration: none; display: inline-flex; align-items: center; gap: 4px; font-weight: 700;">
        Apply &rarr;
      </a>
    </div>
  </div>
`;
  }).join("");
}

function calculateLiveBeceAggregate() {
  let coreSum = 0;
  for (let i = 0; i < BECE_CORE_NAMES.length; i++) {
    const el = document.getElementById(`bece_core_${i}`);
    if (el) coreSum += parseInt(el.value, 10);
  }
  let electives = [];
  for (let i = 0; i < BECE_ELECT_NAMES.length; i++) {
    const el = document.getElementById(`bece_elect_${i}`);
    if (el) electives.push(parseInt(el.value, 10));
  }
  electives.sort((a, b) => a - b);
  const best2Electives = (electives[0] || 9) + (electives[1] || 9);
  const total = coreSum + best2Electives;
  const aggStr = total < 10 ? '0' + total : total;
  document.getElementById("bece_live_agg").innerText = `Aggregate ${aggStr}`;

  const statusEl = document.getElementById("bece_live_status");
  const hintEl = document.getElementById("bece_live_hint");
  if (statusEl) {
    if (total <= 9) {
      statusEl.style.cssText = "font-size: 0.8rem; font-weight: 800; padding: 3px 10px; border-radius: 999px; background: #f0fdf4; color: #16a34a; border: 1px solid #86efac;";
      statusEl.innerText = "Great Score (Top Category A Match)";
      if (hintEl) hintEl.innerText = "Great score! You have a high chance for top Category A boarding schools.";
    } else if (total <= 15) {
      statusEl.style.cssText = "font-size: 0.8rem; font-weight: 800; padding: 3px 10px; border-radius: 999px; background: #eff6ff; color: #1d4ed8; border: 1px solid #bfdbfe;";
      statusEl.innerText = "Good Score (Category B Match)";
      if (hintEl) hintEl.innerText = "Good results. You have a very good chance for Category B schools.";
    } else if (total <= 24) {
      statusEl.style.cssText = "font-size: 0.8rem; font-weight: 800; padding: 3px 10px; border-radius: 999px; background: #fffbeb; color: #b45309; border: 1px solid #fde68a;";
      statusEl.innerText = "Category C or Day School";
      if (hintEl) hintEl.innerText = "Pick Category C boarding or local Category D day schools to be sure of placement.";
    } else {
      statusEl.style.cssText = "font-size: 0.8rem; font-weight: 800; padding: 3px 10px; border-radius: 999px; background: #fef2f2; color: #dc2626; border: 1px solid #fecaca;";
      statusEl.innerText = "Hard to Place / Pick School Yourself";
      if (hintEl) hintEl.innerText = "Your score is high. You may need to pick a school yourself online, try technical school (TVET), or rewrite.";
    }
  }
}

function calculateLiveWassceAggregate() {
  const engGrade = document.getElementById("w_core_eng")?.value || "C6";
  const mathGrade = document.getElementById("w_core_math")?.value || "C6";
  const sciGrade = document.getElementById("w_core_sci")?.value || "C6";
  const socGrade = document.getElementById("w_core_soc")?.value || "C6";

  const eng = WASSCE_VALS[engGrade] || 9;
  const math = WASSCE_VALS[mathGrade] || 9;
  const sci = WASSCE_VALS[sciGrade] || 9;
  const soc = WASSCE_VALS[socGrade] || 9;

  const bestOtherCore = Math.min(sci, soc);
  const coreTotal = eng + math + bestOtherCore;

  let electives = [];
  for (let i = 0; i < 4; i++) {
    const grade = document.getElementById(`w_elect_val_${i}`)?.value;
    if (grade) electives.push(WASSCE_VALS[grade] || 9);
  }
  electives.sort((a, b) => a - b);
  const best3Electives = (electives[0] || 9) + (electives[1] || 9) + (electives[2] || 9);
  const total = coreTotal + best3Electives;
  const aggStr = total < 10 ? '0' + total : total;
  document.getElementById("wassce_live_agg").innerText = `Aggregate ${aggStr}`;

  const statusEl = document.getElementById("wassce_live_status");
  const hintEl = document.getElementById("wassce_live_hint");
  const hasCoreBarrier = (math >= 7 || eng >= 7);

  if (statusEl) {
    if (hasCoreBarrier) {
      statusEl.style.cssText = "font-size: 0.8rem; font-weight: 800; padding: 3px 10px; border-radius: 999px; background: #fef2f2; color: #dc2626; border: 1px solid #fecaca;";
      statusEl.innerText = `Warning: ${math >= 7 ? 'Math ' + mathGrade : ''} ${eng >= 7 ? 'Eng ' + engGrade : ''} Blocks Direct Degree`;
      if (hintEl) hintEl.innerText = "Warning: Public universities cannot take D7, E8, or F9 in Math or English for a degree. You need a diploma (HND) or a NOV/DEC rewrite.";
    } else if (total <= 10) {
      statusEl.style.cssText = "font-size: 0.8rem; font-weight: 800; padding: 3px 10px; border-radius: 999px; background: #f0fdf4; color: #16a34a; border: 1px solid #86efac;";
      statusEl.innerText = "Top Score (Great for Top Universities)";
      if (hintEl) hintEl.innerText = "Great chance for Medicine, Computer Science, Law, and Engineering at Legon and KNUST.";
    } else if (total <= 18) {
      statusEl.style.cssText = "font-size: 0.8rem; font-weight: 800; padding: 3px 10px; border-radius: 999px; background: #eff6ff; color: #1d4ed8; border: 1px solid #bfdbfe;";
      statusEl.innerText = "Qualified for Public University";
      if (hintEl) hintEl.innerText = "Good grades for regular degree courses at Legon, KNUST, UCC, and UPSA.";
    } else if (total <= 24) {
      statusEl.style.cssText = "font-size: 0.8rem; font-weight: 800; padding: 3px 10px; border-radius: 999px; background: #fffbeb; color: #b45309; border: 1px solid #fde68a;";
      statusEl.innerText = "Diploma / Teacher College / Close to Cut-off";
      if (hintEl) hintEl.innerText = "Close to cut-off for degrees. Look at Technical University diplomas (HND) or Teacher Colleges too.";
    } else {
      statusEl.style.cssText = "font-size: 0.8rem; font-weight: 800; padding: 3px 10px; border-radius: 999px; background: #fef2f2; color: #dc2626; border: 1px solid #fecaca;";
      statusEl.innerText = "Diploma (HND) or Rewrite NOV/DEC";
      if (hintEl) hintEl.innerText = "Total score is above 24. A university degree is hard to get without rewriting in NOV/DEC or taking a diploma first.";
    }
  }
}

function showAdvisorBanner(message, tone = "error", focusId = null) {
  let box = document.getElementById("advisor_inline_banner");
  if (!box) {
    box = document.createElement("div");
    box.id = "advisor_inline_banner";
    box.setAttribute("role", "alert");
    box.style.cssText = "margin: 0.85rem 0; padding: 0.85rem 1rem; border-radius: 10px; font-size: 0.88rem; font-weight: 600; line-height: 1.45; display: none;";
    const consentEl = document.getElementById("consent_checkbox");
    const anchor = consentEl ? (consentEl.closest("label") || consentEl.parentElement) : document.getElementById("results_skeleton");
    if (anchor && anchor.parentElement) {
      anchor.parentElement.insertBefore(box, anchor);
    }
  }
  const styles = tone === "success"
    ? { bg: "#f0fdf4", border: "1px solid #86efac", color: "#14532d" }
    : (tone === "info"
        ? { bg: "#f8fafc", border: "1px solid #cbd5e1", color: "#0f172a" }
        : { bg: "#fef2f2", border: "1px solid #fecaca", color: "#991b1b" });
  if (box && box.parentElement) {
    box.style.background = styles.bg;
    box.style.border = styles.border;
    box.style.color = styles.color;
    box.textContent = message;
    box.style.display = "block";
  }
  if (window.showAppNotice) {
    window.showAppNotice(message, tone);
  }
  if (focusId) {
    const target = document.getElementById(focusId);
    if (target) {
      target.focus();
      target.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }
}

async function submitBeceAnalysis(tierOverride = null, unlockCodeOverride = null) {
  const existingBanner = document.getElementById("advisor_inline_banner");
  if (existingBanner) existingBanner.style.display = "none";
  const consent = document.getElementById("consent_checkbox").checked;
  if (!consent) {
    showAdvisorBanner("Please tick the Act 843 privacy consent box before getting your advice.", "error", "consent_checkbox");
    return;
  }
  const btn = document.getElementById("btn_analyze_bece");
  if (window.AggregateButton) {
    window.AggregateButton.start(btn, "Analyzing...");
  } else {
    btn.innerText = "Analyzing...";
    btn.disabled = true;
  }

  const cores = {};
  for (let i = 0; i < BECE_CORE_NAMES.length; i++) {
    cores[BECE_CORE_NAMES[i]] = parseInt(document.getElementById(`bece_core_${i}`).value, 10);
  }
  const electives = {};
  for (let i = 0; i < BECE_ELECT_NAMES.length; i++) {
    electives[BECE_ELECT_NAMES[i]] = parseInt(document.getElementById(`bece_elect_${i}`).value, 10);
  }
  const programme = document.getElementById("bece_programme").value;

  const resSec = document.getElementById("results_section");
  const resSkel = document.getElementById("results_skeleton");
  if (resSec) resSec.style.display = "none";
  if (resSkel) {
    resSkel.style.display = "block";
    resSkel.scrollIntoView({ behavior: "smooth" });
  }
  if (window.SystemLoader) window.SystemLoader.start();

  const chosenTier = tierOverride || activeAdvisoryTier || "FREE";
  const chosenCode = unlockCodeOverride || activeUnlockCode || null;

  try {
    const res = await fetch("/api/advisor/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        exam_type: "BECE",
        consent_given: true,
        cores: cores,
        electives: electives,
        programme: programme,
        tier: chosenTier,
        unlock_code: chosenCode
      })
    });
    const data = await res.json();
    if (res.ok && data.success) {
      renderBeceResults(data.analysis);
    } else {
      if (resSkel) resSkel.style.display = "none";
      showAdvisorBanner("Analysis error: " + (data.message || "Failed to analyze grades."), "error");
    }
  } catch (err) {
    if (resSkel) resSkel.style.display = "none";
    showAdvisorBanner("Network error: " + err.message, "error");
  } finally {
    if (window.AggregateButton) {
      window.AggregateButton.reset(btn, "Get Honest Advice →");
    } else {
      btn.innerText = "Get Honest Advice →";
      btn.disabled = false;
    }
    if (window.SystemLoader) window.SystemLoader.done();
  }
}

async function submitWassceAnalysis(tierOverride = null, unlockCodeOverride = null) {
  const existingBanner = document.getElementById("advisor_inline_banner");
  if (existingBanner) existingBanner.style.display = "none";
  const consent = document.getElementById("consent_checkbox").checked;
  if (!consent) {
    showAdvisorBanner("Please tick the Act 843 privacy consent box before getting your advice.", "error", "consent_checkbox");
    return;
  }
  const btn = document.getElementById("btn_analyze_wassce");
  if (window.AggregateButton) {
    window.AggregateButton.start(btn, "Analyzing...");
  } else {
    btn.innerText = "Analyzing...";
    btn.disabled = true;
  }

  const cores = {
    "English Language": document.getElementById("w_core_eng").value,
    "Core Mathematics": document.getElementById("w_core_math").value,
    "Integrated Science": document.getElementById("w_core_sci").value,
    "Social Studies": document.getElementById("w_core_soc").value,
  };
  const electives = {};
  for (let i = 0; i < 4; i++) {
    const name = document.getElementById(`w_elect_name_${i}`).value.trim() || `Elective ${i + 1}`;
    const grade = document.getElementById(`w_elect_val_${i}`).value;
    electives[name] = grade;
  }
  const programme = document.getElementById("wassce_programme").value;

  const resSec = document.getElementById("results_section");
  const resSkel = document.getElementById("results_skeleton");
  if (resSec) resSec.style.display = "none";
  if (resSkel) {
    resSkel.style.display = "block";
    resSkel.scrollIntoView({ behavior: "smooth" });
  }
  if (window.SystemLoader) window.SystemLoader.start();

  const chosenTier = tierOverride || activeAdvisoryTier || "FREE";
  const chosenCode = unlockCodeOverride || activeUnlockCode || null;

  try {
    const res = await fetch("/api/advisor/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        exam_type: "WASSCE",
        consent_given: true,
        cores: cores,
        electives: electives,
        programme: programme,
        tier: chosenTier,
        unlock_code: chosenCode
      })
    });
    const data = await res.json();
    if (res.ok && data.success) {
      renderWassceResults(data.analysis);
    } else {
      if (resSkel) resSkel.style.display = "none";
      showAdvisorBanner("Analysis error: " + (data.message || "Failed to analyze grades."), "error");
    }
  } catch (err) {
    if (resSkel) resSkel.style.display = "none";
    showAdvisorBanner("Network error: " + err.message, "error");
  } finally {
    if (window.AggregateButton) {
      window.AggregateButton.reset(btn, "Get Honest Advice →");
    } else {
      btn.innerText = "Get Honest Advice →";
      btn.disabled = false;
    }
    if (window.SystemLoader) window.SystemLoader.done();
  }
}

let currentAnalysis = null;

function filterSuggestedCards(filterType, btn) {
  const filterBtns = document.querySelectorAll("#suggested_filters button");
  filterBtns.forEach(b => {
    b.style.background = "";
    b.style.borderColor = "";
    b.style.color = "var(--text-muted)";
    b.style.fontWeight = "700";
  });
  if (btn) {
    btn.style.background = "rgba(245, 158, 11, 0.15)";
    btn.style.borderColor = "var(--ghana-gold)";
    btn.style.color = "var(--text-main)";
    btn.style.fontWeight = "800";
  }

  const cards = document.querySelectorAll("#suggested_institutions_grid .suggested-inst-card");
  cards.forEach(card => {
    const prob = parseInt(card.getAttribute("data-prob") || "0", 10);
    if (filterType === "ALL") {
      card.style.display = "flex";
    } else if (filterType === "HIGH") {
      card.style.display = (prob >= 80) ? "flex" : "none";
    } else if (filterType === "COMPETITIVE") {
      card.style.display = (prob >= 60 && prob < 80) ? "flex" : "none";
    } else if (filterType === "REACH") {
      card.style.display = (prob >= 35 && prob < 60) ? "flex" : "none";
    }
  });
}

function renderFinalVerdict(verdict, examType) {
  const container = document.getElementById("final_verdict_card");
  if (!container) return;
  if (!verdict) {
    container.style.display = "none";
    return;
  }
  container.style.display = "block";

  const isWarning = verdict.tone === "CRITICAL_WARNING" || verdict.tone === "STRICT_REALISTIC" || verdict.tone === "REALISTIC_PROTECTIVE";
  const isDistinction = verdict.tone === "CELEBRATORY_AUTHORITATIVE";

  let headerBg, borderColor, badgeBg, badgeColor, badgeBorder, badgeIcon, badgeText;

  if (isDistinction) {
    headerBg = "#f0fdf4";
    borderColor = "#22c55e";
    badgeBg = "#dcfce7";
    badgeColor = "#15803d";
    badgeBorder = "#86efac";
    badgeIcon = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block; vertical-align:-1px;"><circle cx="12" cy="8" r="7"></circle><polyline points="8.21 13.89 7 23 12 20 17 23 15.79 13.88"></polyline></svg>';
    badgeText = "EXCELLENT RESULTS • YOU QUALIFY";
  } else if (isWarning) {
    headerBg = "#fef2f2";
    borderColor = "#ef4444";
    badgeBg = "#fee2e2";
    badgeColor = "#b91c1c";
    badgeBorder = "#fca5a5";
    badgeIcon = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block; vertical-align:-1px;"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>';
    badgeText = "HONEST ADVICE • IMPORTANT WARNING";
  } else {
    headerBg = "#fffbeb";
    borderColor = "#f59e0b";
    badgeBg = "#fef3c7";
    badgeColor = "#b45309";
    badgeBorder = "#fde68a";
    badgeIcon = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block; vertical-align:-1px;"><polygon points="12 2 2 7 12 12 22 7 12 2"></polygon><polyline points="2 17 12 22 22 17"></polyline><polyline points="2 12 12 17 22 12"></polyline></svg>';
    badgeText = "HONEST ADVICE • WHAT TO DO";
  }

  const nextMovesHtml = (verdict.next_moves || []).map(move => `
<div style="display: flex; align-items: flex-start; gap: 10px; padding: 0.85rem 1rem; background: #ffffff; border: 1px solid var(--border-subtle); border-radius: var(--radius-md); font-size: 0.85rem; color: var(--text-main); line-height: 1.5; box-shadow: 0 1px 3px rgba(0,0,0,0.03);">
  <span style="display: inline-flex; align-items: center; justify-content: center; width: 20px; height: 20px; border-radius: 50%; background: #dcfce7; color: #16a34a; flex-shrink: 0; margin-top: 2px;"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg></span>
  <div>${move}</div>
</div>
  `).join("");

  const mistakesHtml = (verdict.costly_mistakes || []).map(mistake => `
<div style="display: flex; align-items: flex-start; gap: 10px; padding: 0.85rem 1rem; background: #ffffff; border: 1px solid #fee2e2; border-left: 4px solid #ef4444; border-radius: 0 var(--radius-md) var(--radius-md) 0; font-size: 0.85rem; color: #991b1b; line-height: 1.5; box-shadow: 0 1px 3px rgba(0,0,0,0.03);">
  <span style="display: inline-flex; align-items: center; justify-content: center; width: 20px; height: 20px; border-radius: 50%; background: #fee2e2; color: #dc2626; flex-shrink: 0; margin-top: 2px;"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></span>
  <div>${mistake}</div>
</div>
  `).join("");

  container.innerHTML = `
<div style="background: #ffffff; border: 2px solid ${borderColor}; border-radius: var(--radius-lg); overflow: hidden; box-shadow: 0 6px 24px -4px rgba(0, 0, 0, 0.09);">
  
  <!-- Top Banner -->
  <div style="background: ${headerBg}; border-bottom: 1px solid ${borderColor}; padding: 1.5rem 1.75rem;">
    <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px; margin-bottom: 0.75rem;">
      <div style="display: inline-flex; align-items: center; gap: 6px; background: ${badgeBg}; color: ${badgeColor}; border: 1px solid ${badgeBorder}; padding: 4px 12px; border-radius: 999px; font-size: 0.775rem; font-weight: 800; letter-spacing: 0.04em;">
        ${badgeIcon}
        <span>${badgeText}</span>
      </div>
      <span style="font-size: 0.75rem; color: var(--text-dim); font-weight: 700;">Grounded in GES CSSPS &amp; GTEC Rules</span>
    </div>
    
    <h3 style="font-size: 1.35rem; font-weight: 900; color: var(--text-main); margin: 0 0 0.85rem 0; line-height: 1.35;">
      ${verdict.headline}
    </h3>
    
    <!-- Bottom Line Callout -->
    <div style="background: #ffffff; border-left: 4px solid ${borderColor}; border-radius: 0 6px 6px 0; padding: 1rem 1.25rem; box-shadow: var(--shadow-sm);">
      <div style="font-size: 0.725rem; font-weight: 800; text-transform: uppercase; color: var(--text-dim); margin-bottom: 4px; letter-spacing: 0.04em;">
        Simple Summary (For Students &amp; Parents)
      </div>
      <div style="font-size: 0.95rem; font-weight: 700; color: var(--text-main); line-height: 1.55;">
        ${verdict.bottom_line}
      </div>
    </div>
  </div>

  <!-- Actionable Directives Grid -->
  <div style="padding: 1.75rem; display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 290px), 1fr)); gap: 1.5rem; background: #fafafa;">
    
    <!-- Next Moves Column -->
    <div>
      <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 1rem;">
        <span style="display: inline-flex; color: #047857;"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><circle cx="12" cy="12" r="6"></circle><circle cx="12" cy="12" r="2"></circle></svg></span>
        <h4 style="font-size: 0.95rem; font-weight: 800; color: var(--text-main); margin: 0; text-transform: uppercase; letter-spacing: 0.03em;">
          What You Should Do Now (Best Next Steps)
        </h4>
      </div>
      <div style="display: grid; gap: 0.75rem;">
        ${nextMovesHtml}
      </div>
    </div>

    <!-- Costly Mistakes Column -->
    <div>
      <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 1rem;">
        <span style="display: inline-flex; color: #b91c1c;"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg></span>
        <h4 style="font-size: 0.95rem; font-weight: 800; color: #b91c1c; margin: 0; text-transform: uppercase; letter-spacing: 0.03em;">
          Big Mistakes To Avoid (Do Not Do These)
        </h4>
      </div>
      <div style="display: grid; gap: 0.75rem;">
        ${mistakesHtml}
      </div>
    </div>

  </div>

  <!-- Footer Quick Note -->
  <div style="background: #ffffff; border-top: 1px solid var(--border-subtle); padding: 0.85rem 1.75rem; display: flex; justify-content: space-between; align-items: center; font-size: 0.775rem; color: var(--text-muted); flex-wrap: wrap; gap: 8px;">
    <span><strong>Tip for Parents:</strong> Tap <strong>"Share on WhatsApp"</strong> above to send this advice directly to your family or teachers.</span>
    <span style="color: var(--ghana-gold); font-weight: 700;">100% In-Memory Act 843 Zero Persistence</span>
  </div>

</div>
  `;
}

function renderBeceResults(analysis) {
  currentAnalysis = analysis;
  const skeleton = document.getElementById("results_skeleton");
  if (skeleton) skeleton.style.display = "none";
  const section = document.getElementById("results_section");
  section.style.display = "block";
  section.scrollIntoView({ behavior: "smooth" });

  document.getElementById("res_exam_badge").innerText = "BECE → SHS PLACEMENT";
  document.getElementById("res_aggregate_title").innerText = `${analysis.aggregate_string} (${analysis.risk_level})`;
  document.getElementById("res_breakdown").innerText =
    `Core Aggregate: ${analysis.core_aggregate} | Best 2 Electives: ${analysis.elective_aggregate} | Target Programme: ${analysis.preferred_programme}`;

  if (analysis.compliance_attestation_hash) {
    const hashEl = document.getElementById("res_attestation_hash");
    if (hashEl) hashEl.innerHTML = `Act 843 Ephemeral Proof: <span style="color:#0284c7;">${analysis.compliance_attestation_hash}</span>`;
  }

  const printDateEl = document.getElementById("print_report_date");
  if (printDateEl) printDateEl.innerText = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

  // Render Brutally Honest Final Verdict Card
  renderFinalVerdict(analysis.final_verdict, "BECE");

  // Hide WASSCE-only sections
  const sSection = document.getElementById("scholarships_section");
  const dSection = document.getElementById("deficits_section");
  if (sSection) sSection.style.display = "none";
  if (dSection) dSection.style.display = "none";

  // Reality Checks
  const rcContainer = document.getElementById("reality_checks_container");
  rcContainer.innerHTML = "";
  if (analysis.reality_checks && analysis.reality_checks.length > 0) {
    analysis.reality_checks.forEach(check => {
      const box = document.createElement("div");
      box.style.cssText = "background: #fef2f2; border: 1px solid #fecaca; border-radius: var(--radius-md); padding: 0.85rem 1rem; margin-bottom: 0.65rem; color: #b91c1c; font-size: 0.85rem; line-height: 1.5;";
      box.innerHTML = check;
      rcContainer.appendChild(box);
    });
  }

  // Update section title & description
  const suggTitle = document.getElementById("suggested_section_title");
  const suggDesc = document.getElementById("suggested_section_desc");
  if (suggTitle) suggTitle.innerHTML = `Best Recommended Senior High Schools &amp; Your Chances`;
  if (suggDesc) suggDesc.innerHTML = `Based on official GES school selection rules, your score, and Category A/B/C/D school cutoff points.`;

  // Render Suggested Schools with Probabilities
  const suggGrid = document.getElementById("suggested_institutions_grid");
  suggGrid.innerHTML = "";
  if (analysis.suggested_schools && analysis.suggested_schools.length > 0) {
    analysis.suggested_schools.forEach(school => {
      const card = document.createElement("div");
      card.setAttribute("data-prob", school.probability_percent);
      card.setAttribute("data-tier", school.match_tier);

      let catBadgeColor = school.category_code === "CAT_A" ? "background: rgba(245, 158, 11, 0.15); color: #b45309; border: 1px solid #fde68a;" :
        (school.category_code === "CAT_B" ? "background: #eff6ff; color: #1d4ed8; border: 1px solid #bfdbfe;" :
          "background: #f8fafc; color: var(--text-main); border: 1px solid var(--border-subtle);");

      if (school.is_locked) {
        card.className = "suggested-inst-card locked-institution-card";
        card.style.cssText = "border-radius: var(--radius-lg); padding: 1.35rem; display: flex; flex-direction: column; justify-content: space-between; box-shadow: var(--shadow-sm);";
        card.innerHTML = `
          <div class="locked-card-overlay">
            <div style="font-size: 1.75rem; margin-bottom: 6px;">🔒</div>
            <div style="font-size: 0.95rem; font-weight: 900; color: #92400e; margin-bottom: 4px;">
              ${school.category} Match Locked
            </div>
            <div style="font-size: 0.775rem; color: #78350f; margin-bottom: 12px; line-height: 1.4; max-width: 250px;">
              ${school.lock_reason || "Free preview shows 1 sample school. Unlock full placement dossier to reveal institution name, probabilities, and CSSPS role."}
            </div>
            <button type="button" onclick="scrollToPricingTable()" class="btn-safety-guide" style="background: #b45309; color: #ffffff; padding: 0.5rem 1.1rem; font-size: 0.8rem; font-weight: 800; border-radius: var(--radius-md); border: none; cursor: pointer;">
              Unlock In Placement Package &rarr;
            </button>
          </div>
          <div style="filter: blur(5px); opacity: 0.4; pointer-events: none; user-select: none;">
            <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; margin-bottom: 8px;">
              <span style="font-size: 0.72rem; font-weight: 800; padding: 3px 8px; border-radius: 999px; ${catBadgeColor}">${school.category}</span>
              <span style="font-size: 0.7rem; font-weight: 800; background: #fee2e2; color: #b91c1c; padding: 2px 7px; border-radius: 4px;">Locked</span>
            </div>
            <h4 style="font-size: 1.05rem; font-weight: 900; color: var(--text-main); margin: 0 0 4px 0; line-height: 1.3;">
              •••••••• Senior High School
            </h4>
            <div style="font-size: 0.75rem; color: var(--text-dim); margin-bottom: 12px;">
              ${school.region || "Ashanti / Greater Accra"} &bull; Boarding
            </div>
            <div style="background: #f8fafc; border: 1px solid var(--border-subtle); border-radius: var(--radius-md); padding: 0.85rem 1rem; margin-bottom: 12px;">
              <div style="font-size: 1.35rem; font-weight: 900; color: var(--ghana-gold);">••% Chance</div>
            </div>
          </div>
        `;
        suggGrid.appendChild(card);
        return;
      }

      card.className = "suggested-inst-card";
      card.style.cssText = "background: #ffffff; border: 1px solid var(--border-subtle); border-radius: var(--radius-lg); padding: 1.35rem; display: flex; flex-direction: column; justify-content: space-between; box-shadow: var(--shadow-sm);";

      let probColor = school.probability_percent >= 80 ? "#16a34a" : (school.probability_percent >= 60 ? "#d97706" : (school.probability_percent >= 35 ? "#2563eb" : "#dc2626"));
      let probBg = school.probability_percent >= 80 ? "#f0fdf4" : (school.probability_percent >= 60 ? "#fffbeb" : (school.probability_percent >= 35 ? "#eff6ff" : "#fef2f2"));
      let probBorder = school.probability_percent >= 80 ? "#86efac" : (school.probability_percent >= 60 ? "#fde68a" : (school.probability_percent >= 35 ? "#bfdbfe" : "#fecaca"));

      let prereqBadge = school.prerequisites_met
        ? `<span style="font-size: 0.7rem; font-weight: 700; background: #f0fdf4; color: #16a34a; border: 1px solid #86efac; padding: 2px 7px; border-radius: 4px;">Passed Subjects</span>`
        : `<span style="font-size: 0.7rem; font-weight: 800; background: #fef2f2; color: #dc2626; border: 1px solid #fecaca; padding: 2px 7px; border-radius: 4px;">Grade Missing</span>`;

      let sampleBadge = (analysis.tier === "FREE" && school.preview_badge)
        ? `<span style="font-size: 0.7rem; font-weight: 800; background: #f0fdf4; color: #16a34a; border: 1px solid #86efac; padding: 2px 8px; border-radius: 999px;">${school.preview_badge}</span>`
        : "";

      let deltaText = school.delta > 0
        ? `<span style="color: #16a34a; font-weight: 800;">+${school.delta} pts ahead</span>`
        : (school.delta === 0 ? `<span style="color: #d97706; font-weight: 800;">On Cut-off</span>` : `<span style="color: #dc2626; font-weight: 800;">${Math.abs(school.delta)} pts below</span>`);

      card.innerHTML = `
    <div>
      <!-- Card Header -->
      <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; margin-bottom: 8px; flex-wrap: wrap;">
        <div style="display: flex; align-items: center; gap: 6px;">
          <span style="font-size: 0.72rem; font-weight: 800; padding: 3px 8px; border-radius: 999px; ${catBadgeColor}">${school.category}</span>
          ${sampleBadge}
        </div>
        ${prereqBadge}
      </div>

      <h4 style="font-size: 1.05rem; font-weight: 900; color: var(--text-main); margin: 0 0 4px 0; line-height: 1.3;">
        ${school.school_name}
      </h4>
      <div style="font-size: 0.75rem; color: var(--text-dim); margin-bottom: 12px; display: flex; align-items: center; gap: 8px;">
        <span>${school.region}</span>
        <span>&bull;</span>
        <span>${school.gender}</span>
      </div>

      <!-- Probability Gauge -->
      <div style="background: ${probBg}; border: 1px solid ${probBorder}; border-radius: var(--radius-md); padding: 0.85rem 1rem; margin-bottom: 12px;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
          <span style="font-size: 0.75rem; font-weight: 800; text-transform: uppercase; color: ${probColor}; letter-spacing: 0.04em;">
            ${school.tier_label}
          </span>
          <span style="font-size: 1.35rem; font-weight: 900; color: ${probColor};">
            ${school.probability_percent}% <span style="font-size: 0.75rem; font-weight: 700;">Chance</span>
          </span>
        </div>
        
        <!-- Progress Bar -->
        <div style="width: 100%; height: 7px; background: rgba(0, 0, 0, 0.06); border-radius: 999px; overflow: hidden; margin-bottom: 6px;">
          <div style="width: ${school.probability_percent}%; height: 100%; background: ${probColor}; border-radius: 999px; transition: width 0.6s ease-in-out;"></div>
        </div>

        <div style="display: flex; justify-content: space-between; font-size: 0.72rem; color: var(--text-dim);">
          <span>Cut-Off: Agg ${school.cutoff_aggregate}</span>
          <span>${deltaText}</span>
        </div>
      </div>

      <!-- Strategic CSSPS Role -->
      <div style="font-size: 0.75rem; font-weight: 800; color: var(--text-main); margin-bottom: 6px; display: flex; align-items: center; gap: 6px;">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="var(--ghana-gold)" stroke-width="2.5" style="display:inline-block; vertical-align:-1px;"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg> ${school.strategic_role}
      </div>

      <!-- Rationale -->
      <div style="font-size: 0.775rem; color: var(--text-muted); line-height: 1.45; margin-bottom: 10px; background: #f8fafc; border-left: 3px solid ${probColor}; padding: 6px 10px; border-radius: 0 4px 4px 0;">
        ${school.rationale}
      </div>
    </div>

    <!-- Card Footer -->
    <div style="border-top: 1px solid var(--border-subtle); padding-top: 10px; margin-top: 8px; display: flex; justify-content: space-between; align-items: center; font-size: 0.725rem;">
      <span style="color: var(--text-dim);">Strong In: <strong>${school.strong_in.slice(0, 2).join(', ')}</strong></span>
      <span class="card-badge card-badge-fast" style="font-size: 0.68rem;">CSSPS Match</span>
    </div>
  `;
      suggGrid.appendChild(card);
    });
  }

  // Render Placement Ceiling, CSSPS Matrix and Pricing Banners
  renderPreviewLimitBanner(analysis, "BECE");
  renderCsspsChoiceMatrix(analysis);
  renderDecoyPricingTable(analysis);

  // Tiers
  const tContainer = document.getElementById("tiers_container");
  tContainer.innerHTML = "";
  if (analysis.recommended_tiers) {
    analysis.recommended_tiers.forEach(tier => {
      const card = document.createElement("div");
      card.style.cssText = "background: #ffffff; border: 1px solid var(--border-subtle); border-radius: var(--radius-md); padding: 1.25rem; box-shadow: var(--shadow-sm);";

      let badgeStyle = tier.status === "QUALIFIED" ? "background: #f0fdf4; color: #047857; border: 1px solid #86efac;" : "background: #fffbeb; color: #b45309; border: 1px solid #fde68a;";

      let schoolsHtml = "";
      if (tier.sample_schools && tier.sample_schools.length > 0) {
        schoolsHtml = `<div style="display: flex; flex-wrap: wrap; gap: 6px; margin-top: 0.75rem;">` +
          tier.sample_schools.map(s => `<span style="background: #f1f5f9; padding: 3px 8px; border-radius: 4px; font-size: 0.75rem; color: var(--text-muted);">${s.name} (${s.region})</span>`).join("") +
          `</div>`;
      }

      card.innerHTML = `
    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.35rem;">
      <h4 style="font-size: 1rem; font-weight: 800; color: var(--text-main); margin: 0;">${tier.tier_name}</h4>
      <span style="font-size: 0.7rem; font-weight: 700; padding: 2px 8px; border-radius: 4px; ${badgeStyle}">${tier.status}</span>
    </div>
    <p style="font-size: 0.825rem; color: var(--text-muted); margin: 0 0 0.5rem 0;">${tier.description}</p>
    <div style="font-size: 0.75rem; color: var(--text-dim);">Recommended Cutoff Range: Aggregate ${tier.aggregate_range[0]} – ${tier.aggregate_range[1]}</div>
    ${schoolsHtml}
  `;
      tContainer.appendChild(card);
    });
  }

  // Roadmap
  const rContainer = document.getElementById("roadmap_container");
  rContainer.innerHTML = "";
  if (analysis.roadmap) {
    analysis.roadmap.forEach(item => {
      const step = document.createElement("div");
      step.style.cssText = "display: flex; gap: 12px; background: #f8fafc; border: 1px solid var(--border-subtle); border-left: 3px solid var(--ghana-gold); padding: 0.85rem 1rem; border-radius: 0 var(--radius-md) var(--radius-md) 0;";
      step.innerHTML = `
    <div style="font-size: 1.1rem; font-weight: 900; color: var(--ghana-gold); line-height: 1;">${item.step}</div>
    <div>
      <div style="font-size: 0.875rem; font-weight: 800; color: var(--text-main); margin-bottom: 2px;">${item.title}</div>
      <div style="font-size: 0.8rem; color: var(--text-muted); line-height: 1.4;">${item.action}</div>
    </div>
  `;
      rContainer.appendChild(step);
    });
  }
}

function renderWassceResults(analysis) {
  currentAnalysis = analysis;
  const skeleton = document.getElementById("results_skeleton");
  if (skeleton) skeleton.style.display = "none";
  const section = document.getElementById("results_section");
  section.style.display = "block";
  section.scrollIntoView({ behavior: "smooth" });

  document.getElementById("res_exam_badge").innerText = "WASSCE → COLLEGE & UNIVERSITY";
  document.getElementById("res_aggregate_title").innerText = `${analysis.aggregate_string} (${analysis.eligibility_status.replace(/_/g, ' ')})`;
  document.getElementById("res_breakdown").innerText =
    `Core Aggregate: ${analysis.core_aggregate} | Best 3 Electives: ${analysis.elective_aggregate} | Field: ${analysis.interest_area}`;

  if (analysis.compliance_attestation_hash) {
    const hashEl = document.getElementById("res_attestation_hash");
    if (hashEl) hashEl.innerHTML = `Act 843 Ephemeral Proof: <span style="color:#0284c7;">${analysis.compliance_attestation_hash}</span>`;
  }

  const printDateEl = document.getElementById("print_report_date");
  if (printDateEl) printDateEl.innerText = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

  // Render Brutally Honest Final Verdict Card
  renderFinalVerdict(analysis.final_verdict, "WASSCE");

  // Reality Checks
  const rcContainer = document.getElementById("reality_checks_container");
  rcContainer.innerHTML = "";
  if (analysis.reality_checks && analysis.reality_checks.length > 0) {
    analysis.reality_checks.forEach(check => {
      const box = document.createElement("div");
      box.style.cssText = "background: #fef2f2; border: 1px solid #fecaca; border-radius: var(--radius-md); padding: 0.85rem 1rem; margin-bottom: 0.65rem; color: #b91c1c; font-size: 0.85rem; line-height: 1.5;";
      box.innerHTML = check;
      rcContainer.appendChild(box);
    });
  }

  // Update section title & description
  const suggTitle = document.getElementById("suggested_section_title");
  const suggDesc = document.getElementById("suggested_section_desc");
  if (suggTitle) suggTitle.innerHTML = `Best Recommended Colleges &amp; Universities &amp; Your Chances`;
  if (suggDesc) suggDesc.innerHTML = `Matching based on official university cutoff points, subject requirements, and admission rules.`;

  // Render Suggested Institutions with Probabilities
  const suggGrid = document.getElementById("suggested_institutions_grid");
  suggGrid.innerHTML = "";
  if (analysis.suggested_institutions && analysis.suggested_institutions.length > 0) {
    analysis.suggested_institutions.forEach(inst => {
      const card = document.createElement("div");
      card.setAttribute("data-prob", inst.probability_percent);
      card.setAttribute("data-tier", inst.match_tier);

      let typeBadgeColor = inst.institution_type === "PUBLIC_DEGREE"
        ? "background: rgba(245, 158, 11, 0.15); color: #b45309; border: 1px solid #fde68a;"
        : "background: #eff6ff; color: #1d4ed8; border: 1px solid #bfdbfe;";
      let typeLabel = inst.institution_type === "PUBLIC_DEGREE" ? "Public Degree" : "Technical Univ / HND";

      if (inst.is_locked) {
        card.className = "suggested-inst-card locked-institution-card";
        card.style.cssText = "border-radius: var(--radius-lg); padding: 1.35rem; display: flex; flex-direction: column; justify-content: space-between; box-shadow: var(--shadow-sm);";
        card.innerHTML = `
          <div class="locked-card-overlay">
            <div style="font-size: 1.75rem; margin-bottom: 6px;">🔒</div>
            <div style="font-size: 0.95rem; font-weight: 900; color: #92400e; margin-bottom: 4px;">
              ${inst.institution_code || "University"} Match Locked
            </div>
            <div style="font-size: 0.775rem; color: #78350f; margin-bottom: 12px; line-height: 1.4; max-width: 250px;">
              ${inst.lock_reason || "Free preview shows 1 sample institution. Upgrade to reveal all departmental cutoffs and calculated admission probabilities."}
            </div>
            <button type="button" onclick="scrollToPricingTable()" class="btn-safety-guide" style="background: #b45309; color: #ffffff; padding: 0.5rem 1.1rem; font-size: 0.8rem; font-weight: 800; border-radius: var(--radius-md); border: none; cursor: pointer;">
              Unlock In Placement Package &rarr;
            </button>
          </div>
          <div style="filter: blur(5px); opacity: 0.4; pointer-events: none; user-select: none;">
            <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; margin-bottom: 8px;">
              <span style="font-size: 0.72rem; font-weight: 800; padding: 3px 8px; border-radius: 999px; ${typeBadgeColor}">${inst.institution_code} &bull; ${typeLabel}</span>
              <span style="font-size: 0.7rem; font-weight: 800; background: #fee2e2; color: #b91c1c; padding: 2px 7px; border-radius: 4px;">Locked</span>
            </div>
            <h4 style="font-size: 1.05rem; font-weight: 900; color: var(--text-main); margin: 0 0 4px 0; line-height: 1.3;">
              •••••••• University Programme
            </h4>
            <div style="font-size: 0.75rem; color: var(--text-dim); margin-bottom: 12px;">
              Locked Institution
            </div>
            <div style="background: #f8fafc; border: 1px solid var(--border-subtle); border-radius: var(--radius-md); padding: 0.85rem 1rem; margin-bottom: 12px;">
              <div style="font-size: 1.35rem; font-weight: 900; color: var(--ghana-gold);">••% Chance</div>
            </div>
          </div>
        `;
        suggGrid.appendChild(card);
        return;
      }

      card.className = "suggested-inst-card";
      card.style.cssText = "background: #ffffff; border: 1px solid var(--border-subtle); border-radius: var(--radius-lg); padding: 1.35rem; display: flex; flex-direction: column; justify-content: space-between; box-shadow: var(--shadow-sm);";

      let probColor = inst.probability_percent >= 80 ? "#16a34a" : (inst.probability_percent >= 60 ? "#d97706" : (inst.probability_percent >= 35 ? "#2563eb" : "#dc2626"));
      let probBg = inst.probability_percent >= 80 ? "#f0fdf4" : (inst.probability_percent >= 60 ? "#fffbeb" : (inst.probability_percent >= 35 ? "#eff6ff" : "#fef2f2"));
      let probBorder = inst.probability_percent >= 80 ? "#86efac" : (inst.probability_percent >= 60 ? "#fde68a" : (inst.probability_percent >= 35 ? "#bfdbfe" : "#fecaca"));

      let prereqBadge = inst.prerequisites_met
        ? `<span style="font-size: 0.7rem; font-weight: 700; background: #f0fdf4; color: #16a34a; border: 1px solid #86efac; padding: 2px 7px; border-radius: 4px;">Subjects Passed</span>`
        : `<span style="font-size: 0.7rem; font-weight: 800; background: #fef2f2; color: #dc2626; border: 1px solid #fecaca; padding: 2px 7px; border-radius: 4px;">Grade Missing</span>`;

      let sampleBadge = (analysis.tier === "FREE" && inst.preview_badge)
        ? `<span style="font-size: 0.7rem; font-weight: 800; background: #f0fdf4; color: #16a34a; border: 1px solid #86efac; padding: 2px 8px; border-radius: 999px;">${escapeHtml(inst.preview_badge)}</span>`
        : "";

      let deltaText = inst.delta > 0
        ? `<span style="color: #16a34a; font-weight: 800;">+${inst.delta} pts ahead</span>`
        : (inst.delta === 0 ? `<span style="color: #d97706; font-weight: 800;">On Cut-off</span>` : `<span style="color: #dc2626; font-weight: 800;">${Math.abs(inst.delta)} pts below</span>`);

      card.innerHTML = `
    <div>
      <!-- Card Header -->
      <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; margin-bottom: 8px; flex-wrap: wrap;">
        <div style="display: flex; align-items: center; gap: 6px;">
          <span style="font-size: 0.72rem; font-weight: 800; padding: 3px 8px; border-radius: 999px; ${typeBadgeColor}">${inst.institution_code} &bull; ${typeLabel}</span>
          ${sampleBadge}
        </div>
        ${prereqBadge}
      </div>

      <h4 style="font-size: 1.05rem; font-weight: 900; color: var(--text-main); margin: 0 0 4px 0; line-height: 1.3;">
        ${escapeHtml(inst.programme_name)}
      </h4>
      <div style="font-size: 0.75rem; color: var(--text-dim); margin-bottom: 12px;">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="display:inline-block; vertical-align:-1px; margin-right:4px;"><path d="M3 21h18M3 10h18M5 6l7-3 7 3M4 10v11M20 10v11M8 14v3M12 14v3M16 14v3"></path></svg>${escapeHtml(inst.institution_name)}
      </div>

      <!-- Probability Gauge -->
      <div style="background: ${probBg}; border: 1px solid ${probBorder}; border-radius: var(--radius-md); padding: 0.85rem 1rem; margin-bottom: 12px;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
          <span style="font-size: 0.75rem; font-weight: 800; text-transform: uppercase; color: ${probColor}; letter-spacing: 0.04em;">
            ${inst.tier_label}
          </span>
          <span style="font-size: 1.35rem; font-weight: 900; color: ${probColor};">
            ${inst.probability_percent}% <span style="font-size: 0.75rem; font-weight: 700;">Chance</span>
          </span>
        </div>
        
        <!-- Progress Bar -->
        <div style="width: 100%; height: 7px; background: rgba(0, 0, 0, 0.06); border-radius: 999px; overflow: hidden; margin-bottom: 6px;">
          <div style="width: ${inst.probability_percent}%; height: 100%; background: ${probColor}; border-radius: 999px; transition: width 0.6s ease-in-out;"></div>
        </div>

        <div style="display: flex; justify-content: space-between; font-size: 0.72rem; color: var(--text-dim);">
          <span>Cutoff: Aggregate ${inst.cutoff_aggregate}</span>
          <span>${deltaText}</span>
        </div>
      </div>

      <!-- Strategic Role -->
      <div style="font-size: 0.75rem; font-weight: 800; color: var(--text-main); margin-bottom: 6px; display: flex; align-items: center; gap: 6px;">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="var(--ghana-gold)" stroke-width="2.5" style="display:inline-block; vertical-align:-1px;"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg> Strategic Role: ${inst.strategic_role}
      </div>

      <!-- Rationale -->
      <div style="font-size: 0.775rem; color: var(--text-muted); line-height: 1.45; margin-bottom: 10px; background: #f8fafc; border-left: 3px solid ${probColor}; padding: 6px 10px; border-radius: 0 4px 4px 0;">
        ${inst.rationale}
      </div>
    </div>

    <!-- Card Footer -->
    <div style="border-top: 1px solid var(--border-subtle); padding-top: 10px; margin-top: 8px; display: flex; justify-content: space-between; align-items: center; font-size: 0.725rem; flex-wrap: wrap; gap: 6px;">
      <span style="color: var(--text-dim);">Deadline: <strong>${inst.application_deadline}</strong> &bull; GH₵ ${Number(inst.voucher_cost_ghs).toFixed(2)}</span>
      <a href="${inst.portal_url}" target="_blank" rel="noopener noreferrer" style="color: var(--ghana-gold); text-decoration: none; font-weight: 800;">
        School Website &rarr;
      </a>
    </div>
  `;
      suggGrid.appendChild(card);
    });
  }

  // Render Placement Ceiling and Pricing Banners
  renderPreviewLimitBanner(analysis, "WASSCE");
  renderDecoyPricingTable(analysis);

  // Pathways
  const tContainer = document.getElementById("tiers_container");
  tContainer.innerHTML = "";
  if (analysis.pathways) {
    analysis.pathways.forEach(p => {
      const card = document.createElement("div");
      card.style.cssText = "background: #ffffff; border: 1px solid var(--border-subtle); border-radius: var(--radius-md); padding: 1.25rem; box-shadow: var(--shadow-sm);";

      let progHtml = "";
      if (p.programmes && p.programmes.length > 0) {
        progHtml = `<div style="margin-top: 0.75rem;">` +
          p.programmes.map(prog => `
        <div style="background: #f8fafc; border: 1px solid var(--border-subtle); border-radius: 6px; padding: 0.6rem 0.85rem; margin-bottom: 0.4rem;">
          <div style="display: flex; justify-content: space-between; font-weight: 700; font-size: 0.825rem; color: var(--text-main);">
            <span>${prog.category} (${prog.programmes.join(', ')})</span>
            <span class="card-badge card-badge-fast">${prog.fit}</span>
          </div>
          <div style="font-size: 0.75rem; color: var(--text-dim); margin-top: 2px;">Typical: ${prog.typical_institutions.join(', ')} (Cutoff: ${prog.cutoff_range[0]}–${prog.cutoff_range[1]})</div>
        </div>
      `).join("") + `</div>`;
      }

      let extraHtml = "";
      if (p.recommended_programmes) {
        extraHtml = `<div style="display: flex; flex-wrap: wrap; gap: 6px; margin-top: 0.6rem;">` +
          p.recommended_programmes.map(pr => `<span style="background: #fffbeb; border: 1px solid #fde68a; padding: 3px 8px; border-radius: 4px; font-size: 0.75rem; color: #b45309;">${pr}</span>`).join("") +
          `</div>`;
      }

      let liveMatchesHtml = "";
      if (p.live_matches && p.live_matches.length > 0) {
        liveMatchesHtml = `
      <div style="margin-top: 1rem; border-top: 1px dashed var(--border-subtle); padding-top: 0.85rem;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.75rem; flex-wrap: wrap; gap: 6px;">
          <span style="font-size: 0.8rem; font-weight: 800; color: var(--ghana-gold); text-transform: uppercase; letter-spacing: 0.05em; display: flex; align-items: center; gap: 6px;">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="color:var(--ghana-gold);"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg> Official Course Cut-Offs &amp; Requirements
          </span>
          <span style="font-size: 0.7rem; color: var(--text-dim);">${p.live_matches.length} Verified Courses</span>
        </div>
        <div style="display: grid; gap: 0.65rem;">
    ` + p.live_matches.map(m => {
          let fitBadgeClass = m.fit === "Strong Match" ? "background: #f0fdf4; color: #047857; border: 1px solid #86efac;" :
            (m.fit === "Competitive" ? "background: #fffbeb; color: #b45309; border: 1px solid #fde68a;" :
              "background: #eff6ff; color: #1d4ed8; border: 1px solid #bfdbfe;");

          let prereqBadge = (m.prerequisites_met === false)
            ? `<span style="font-size: 0.7rem; font-weight: 800; background: #fef2f2; color: #b91c1c; border: 1px solid #fecaca; padding: 2px 7px; border-radius: 4px;">Missing Required Grade</span>`
            : `<span style="font-size: 0.7rem; font-weight: 700; background: #f0fdf4; color: #047857; border: 1px solid #86efac; padding: 2px 6px; border-radius: 4px;">Subjects Passed</span>`;

          let prereqBox = "";
          if (m.prerequisites_met === false) {
            prereqBox = `
          <div style="background: #fef2f2; border: 1px solid #fee2e2; border-left: 3px solid #dc2626; padding: 6px 10px; border-radius: 4px; font-size: 0.74rem; color: #b91c1c; margin-top: 6px; line-height: 1.4;">
            <strong style="color: #dc2626;">Required Subject Missing:</strong> ${escapeHtml(m.prerequisite_details || "Check subject requirements")}
            <div style="color: #b91c1c; font-size: 0.7rem; margin-top: 2px;">Do not buy an application form for this course until you rewrite and pass this required subject in NOV/DEC.</div>
          </div>
        `;
          }

          return `
        <div style="background: #f8fafc; border: 1px solid var(--border-subtle); border-radius: 6px; padding: 0.75rem 0.9rem;">
          <div style="display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 8px; margin-bottom: 4px;">
            <div>
              <span style="font-weight: 800; font-size: 0.875rem; color: var(--text-main);">${m.programme_name}</span>
              <span style="font-size: 0.75rem; color: var(--text-dim); margin-left: 6px;">&bull; ${m.institution_name} (${m.institution_code})</span>
            </div>
            <div style="display: flex; align-items: center; gap: 6px;">
              <span style="font-size: 0.75rem; font-weight: 800; color: #b45309; background: #fffbeb; border: 1px solid #fde68a; padding: 2px 7px; border-radius: 4px;">Cutoff: Aggregate ${m.cutoff_aggregate}</span>
              <span style="font-size: 0.7rem; font-weight: 700; padding: 2px 6px; border-radius: 4px; ${fitBadgeClass}">${m.fit}</span>
              ${prereqBadge}
            </div>
          </div>
          <div style="font-size: 0.75rem; color: var(--text-muted); line-height: 1.4; margin-bottom: 4px;">
            <strong style="color: var(--text-main);">Requirements:</strong> ${escapeHtml(m.mandatory_requirements)}
          </div>
          ${prereqBox}
          <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px; font-size: 0.725rem; color: var(--text-dim); border-top: 1px solid var(--border-subtle); padding-top: 6px; margin-top: 6px;">
            <span>Deadline: <strong style="color: var(--text-main);">${m.application_deadline}</strong> &bull; Voucher: <strong style="color: var(--text-main);">GH₵ ${Number(m.voucher_cost_ghs).toFixed(2)}</strong></span>
            <a href="${m.portal_url}" target="_blank" rel="noopener noreferrer" style="color: var(--ghana-gold); text-decoration: none; font-weight: 700; display: inline-flex; align-items: center; gap: 4px;">
              School Website &rarr;
            </a>
          </div>
        </div>
      `;
        }).join("") + `</div></div>`;
      }

      card.innerHTML = `
    <h4 style="font-size: 1rem; font-weight: 800; color: var(--text-main); margin-bottom: 0.35rem;">${p.title}</h4>
    <p style="font-size: 0.825rem; color: var(--text-muted); margin: 0 0 0.5rem 0;">${p.description}</p>
    ${p.benefits ? `<div style="font-size: 0.775rem; color: #047857; font-weight: 600;">${p.benefits}</div>` : ''}
    ${progHtml}
    ${liveMatchesHtml}
    ${extraHtml}
  `;
      tContainer.appendChild(card);
    });
  }

  // Render Scholarships & Bursaries
  const sSection = document.getElementById("scholarships_section");
  const sContainer = document.getElementById("scholarships_container");
  const sBadge = document.getElementById("scholarships_count_badge");
  if (analysis.scholarships && analysis.scholarships.length > 0) {
    sSection.style.display = "block";
    sBadge.innerText = `${analysis.scholarships.length} Verified Opportunities`;
    sContainer.innerHTML = analysis.scholarships.map(s => {
    const badgeLabel = escapeHtml(s.badge || "Eligible");
    let tierBadge = s.match_tier === "HIGH_COMPETITIVENESS"
      ? `<span style="font-size: 0.7rem; font-weight: 800; background: #f0fdf4; color: #047857; border: 1px solid #86efac; padding: 2px 7px; border-radius: 4px;">${badgeLabel}</span>`
      : (s.match_tier === "COMPETITIVE"
        ? `<span style="font-size: 0.7rem; font-weight: 800; background: #fffbeb; color: #b45309; border: 1px solid #fde68a; padding: 2px 7px; border-radius: 4px;">${badgeLabel}</span>`
        : `<span style="font-size: 0.7rem; font-weight: 700; background: #eff6ff; color: #1d4ed8; border: 1px solid #bfdbfe; padding: 2px 7px; border-radius: 4px;">${badgeLabel}</span>`);
    const safeUrl = (s.portal_url && /^https?:\/\//i.test(s.portal_url)) ? s.portal_url : "#";
    return `
  <div style="background: #ffffff; border: 1px solid var(--border-subtle); border-radius: var(--radius-md); padding: 1.25rem; display: flex; flex-direction: column; justify-content: space-between; box-shadow: var(--shadow-sm);">
    <div>
      <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; margin-bottom: 6px;">
        <span style="font-size: 0.72rem; color: var(--text-dim); text-transform: uppercase; font-weight: 700;">${escapeHtml(s.sponsor || "Scholarship Sponsor")}</span>
        ${tierBadge}
      </div>
      <h4 style="font-size: 1.05rem; font-weight: 800; color: var(--text-main); margin: 0 0 6px 0;">${escapeHtml(s.name)}</h4>
      <div style="font-size: 0.78rem; font-weight: 800; color: #92400e; margin-bottom: 8px; background: #fffbeb; border: 1px solid #fde68a; padding: 4px 8px; border-radius: 4px; display: inline-block;">
        ${escapeHtml(s.category || "Grant")}
      </div>
      <div style="font-size: 0.8rem; color: var(--text-muted); line-height: 1.4; margin-bottom: 8px;">
        <strong>Coverage:</strong> ${escapeHtml(s.coverage || "Tuition / Stipend support")}
      </div>
      <div style="font-size: 0.78rem; color: var(--text-dim); line-height: 1.4; margin-bottom: 10px;">
        <strong>Eligibility:</strong> ${escapeHtml(s.requirements || "See official portal criteria")}
      </div>
    </div>
    <div style="border-top: 1px solid var(--border-subtle); padding-top: 8px; display: flex; justify-content: space-between; align-items: center; gap: 8px; font-size: 0.75rem;">
      <span style="color: var(--text-dim);">Window: <strong style="color: var(--text-main);">${escapeHtml(s.application_window || "Annual")}</strong></span>
      <a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer" class="btn-lookup" style="padding: 0.35rem 0.75rem; font-size: 0.75rem; text-decoration: none; font-weight: 700;">
        Official Portal &rarr;
      </a>
    </div>
  </div>
`;
  }).join("");
  } else {
    sSection.style.display = "none";
  }

  // Render Deficits & NOV/DEC Remedial Strategy
  const dSection = document.getElementById("deficits_section");
  const dContainer = document.getElementById("deficits_container");
  if (analysis.deficits_analysis && analysis.deficits_analysis.has_deficits) {
    dSection.style.display = "block";
    const d = analysis.deficits_analysis;
    const scenarios = Array.isArray(d.scenarios) ? d.scenarios : [];
    const rg = d.remedial_guidance || {};

    const bottleneckBadges = scenarios.map(sc =>
      `<span style="background: #fef2f2; border: 1px solid #fecaca; color: #b91c1c; font-weight: 800; font-size: 0.775rem; padding: 3px 8px; border-radius: 4px;">${escapeHtml(sc.subject)}: Grade ${escapeHtml(sc.current_grade)}</span>`
    ).join(" ");

    const scenariosHtml = scenarios.length > 0 ? `
      <div style="display: grid; gap: 0.85rem; margin-top: 1rem;">
        ${scenarios.map(sc => {
          const samples = Array.isArray(sc.unlocked_samples) ? sc.unlocked_samples : [];
          return `
          <div style="background: #ffffff; border: 1px solid var(--border-subtle); border-radius: var(--radius-md); padding: 1rem;">
            <div style="display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 8px; margin-bottom: 6px;">
              <div>
                <span style="font-weight: 800; font-size: 0.95rem; color: var(--text-main);">Rewrite Subject: ${escapeHtml(sc.subject)}</span>
                <span style="font-size: 0.78rem; color: var(--text-dim); margin-left: 8px;">(Improve ${escapeHtml(sc.current_grade)} &rarr; ${escapeHtml(sc.target_grade)})</span>
              </div>
              <div style="display: flex; gap: 8px; align-items: center;">
                <span style="font-size: 0.75rem; font-weight: 800; color: #047857; background: #f0fdf4; border: 1px solid #86efac; padding: 2px 8px; border-radius: 4px;">
                  -${escapeHtml(sc.aggregate_drop)} pts
                </span>
                <span style="font-size: 0.85rem; font-weight: 900; color: #92400e;">
                  New Aggregate: ${escapeHtml(sc.projected_aggregate)}
                </span>
              </div>
            </div>
            <div style="font-size: 0.8rem; color: var(--text-main); margin-bottom: 6px;">
              <strong>Newly Unlocked Options (+${escapeHtml(sc.additional_programmes_unlocked || 0)}):</strong>
            </div>
            <div style="display: flex; flex-wrap: wrap; gap: 6px;">
              ${samples.length > 0
                ? samples.map(p => `<span style="background: #fffbeb; border: 1px solid #fde68a; color: #92400e; font-size: 0.75rem; font-weight: 700; padding: 2px 7px; border-radius: 4px;">${escapeHtml(p)}</span>`).join("")
                : `<span style="font-size: 0.75rem; color: var(--text-muted);">Improves overall competitiveness across matched programmes.</span>`}
            </div>
          </div>`;
        }).join("")}
      </div>
    ` : "";

    const rgPortal = (rg.portal_url && /^https?:\/\//i.test(rg.portal_url)) ? rg.portal_url : "https://registration.waecgh.org";
    dContainer.innerHTML = `
      <div style="background: #fffbeb; border: 1px solid #fde68a; border-radius: var(--radius-md); padding: 1.25rem;">
        <div style="margin-bottom: 0.75rem;">
          <div style="font-size: 0.78rem; color: #92400e; margin-bottom: 6px; text-transform: uppercase; font-weight: 800;">Subjects Holding Back Your Best-6 Score:</div>
          <div style="display: flex; flex-wrap: wrap; gap: 6px;">${bottleneckBadges}</div>
        </div>
        <p style="font-size: 0.85rem; color: var(--text-main); line-height: 1.45; margin: 0 0 0.5rem 0;">
          <strong>${escapeHtml(rg.policy || "GTEC Two-Sitting Policy")}:</strong> ${escapeHtml(rg.explanation || "You may combine results from two sittings.")}
        </p>
        <div style="font-size: 0.78rem; color: var(--text-muted); display: flex; flex-wrap: wrap; gap: 12px; align-items: center;">
          <span>Registration: <strong>${escapeHtml(rg.registration_window || "May - July")}</strong></span>
          <span>Exam: <strong>${escapeHtml(rg.examination_window || "September - October")}</strong></span>
          <a href="${escapeHtml(rgPortal)}" target="_blank" rel="noopener noreferrer" style="color: var(--brand-emerald); font-weight: 700; text-decoration: underline;">WAEC Registration Portal &rarr;</a>
        </div>
        ${scenariosHtml}
      </div>
    `;
  } else {
    dSection.style.display = "none";
  }

  // Roadmap
  const rContainer = document.getElementById("roadmap_container");
  rContainer.innerHTML = "";
  if (analysis.roadmap) {
    analysis.roadmap.forEach(item => {
      const step = document.createElement("div");
      step.style.cssText = "display: flex; gap: 12px; background: #f8fafc; border: 1px solid var(--border-subtle); border-left: 3px solid var(--ghana-gold); padding: 0.85rem 1rem; border-radius: 0 var(--radius-md) var(--radius-md) 0;";
      step.innerHTML = `
    <div style="font-size: 1.1rem; font-weight: 900; color: var(--ghana-gold); line-height: 1;">${item.step}</div>
    <div>
      <div style="font-size: 0.875rem; font-weight: 800; color: var(--text-main); margin-bottom: 2px;">${item.title}</div>
      <div style="font-size: 0.8rem; color: var(--text-muted); line-height: 1.4;">${item.action}</div>
    </div>
  `;
      rContainer.appendChild(step);
    });
  }
}

function openDossierModal() {
  if (!currentAnalysis) {
    showAdvisorBanner("Please complete an evaluation first.", "error");
    return;
  }
  const modal = document.getElementById("dossier_modal");
  const textEl = document.getElementById("dossier_plaintext");
  const hashEl = document.getElementById("dossier_hash_display");
  const titleEl = document.getElementById("dossier_title_display");

  if (textEl) textEl.value = currentAnalysis.whatsapp_share_text || "";
  if (hashEl) hashEl.innerText = currentAnalysis.compliance_attestation_hash || "EPHEMERAL_ACT_843";
  if (titleEl) titleEl.innerText = `${currentAnalysis.aggregate_string || "CANDIDATE"} ADMISSIONS DOSSIER`;

  if (modal) modal.style.display = "flex";
}

function closeDossierModal() {
  const modal = document.getElementById("dossier_modal");
  if (modal) modal.style.display = "none";
}

function printDossierCard() {
  document.body.classList.add("printing-modal");
  window.print();
  setTimeout(() => {
    document.body.classList.remove("printing-modal");
  }, 1000);
}

function copyDossierText() {
  const textEl = document.getElementById("dossier_plaintext");
  if (!textEl) return;
  textEl.select();
  navigator.clipboard.writeText(textEl.value).then(() => {
    const btn = document.getElementById("btn_copy_dossier");
    if (btn) {
      const orig = btn.innerHTML;
      btn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block; vertical-align:-1px; margin-right:4px;"><polyline points="20 6 9 17 4 12"></polyline></svg> Copied to Clipboard!';
      setTimeout(() => { btn.innerHTML = orig; }, 2200);
    }
  }).catch(() => {
    showAdvisorBanner("Dossier text selected — press Copy to save.", "info");
  });
}

function applyBecePreset(type) {
  if (type === 'distinction') {
    for (let i = 0; i < 4; i++) {
      const el = document.getElementById(`bece_core_${i}`);
      if (el) el.value = "1";
    }
    for (let i = 0; i < BECE_ELECT_NAMES.length; i++) {
      const el = document.getElementById(`bece_elect_${i}`);
      if (el) el.value = "1";
    }
    const prog = document.getElementById("bece_programme");
    if (prog) prog.value = "General Science";
  } else if (type === 'competitive') {
    for (let i = 0; i < 4; i++) {
      const el = document.getElementById(`bece_core_${i}`);
      if (el) el.value = "2";
    }
    for (let i = 0; i < BECE_ELECT_NAMES.length; i++) {
      const el = document.getElementById(`bece_elect_${i}`);
      if (el) el.value = "2";
    }
    const prog = document.getElementById("bece_programme");
    if (prog) prog.value = "General Arts";
  } else if (type === 'self_placement') {
    for (let i = 0; i < 4; i++) {
      const el = document.getElementById(`bece_core_${i}`);
      if (el) el.value = "4";
    }
    for (let i = 0; i < BECE_ELECT_NAMES.length; i++) {
      const el = document.getElementById(`bece_elect_${i}`);
      if (el) el.value = "4";
    }
    const prog = document.getElementById("bece_programme");
    if (prog) prog.value = "Business";
  } else if (type === 'hazard') {
    for (let i = 0; i < 4; i++) {
      const el = document.getElementById(`bece_core_${i}`);
      if (el) el.value = (i === 1) ? "8" : "6";
    }
    for (let i = 0; i < BECE_ELECT_NAMES.length; i++) {
      const el = document.getElementById(`bece_elect_${i}`);
      if (el) el.value = "7";
    }
    const prog = document.getElementById("bece_programme");
    if (prog) prog.value = "Technical / CTVET";
  }
  calculateLiveBeceAggregate();
}

function applyWasscePreset(type) {
  if (type === 'medicine') {
    document.getElementById("w_core_eng").value = "A1";
    document.getElementById("w_core_math").value = "A1";
    document.getElementById("w_core_sci").value = "A1";
    document.getElementById("w_core_soc").value = "B2";
    document.getElementById("w_elect_name_0").value = "Biology";
    document.getElementById("w_elect_val_0").value = "A1";
    document.getElementById("w_elect_name_1").value = "Chemistry";
    document.getElementById("w_elect_val_1").value = "A1";
    document.getElementById("w_elect_name_2").value = "Physics";
    document.getElementById("w_elect_val_2").value = "B2";
    document.getElementById("wassce_programme").value = "Medicine & Health Sciences";
  } else if (type === 'engineering') {
    document.getElementById("w_core_eng").value = "B2";
    document.getElementById("w_core_math").value = "A1";
    document.getElementById("w_core_sci").value = "B2";
    document.getElementById("w_core_soc").value = "C4";
    document.getElementById("w_elect_name_0").value = "Elective Mathematics";
    document.getElementById("w_elect_val_0").value = "A1";
    document.getElementById("w_elect_name_1").value = "Physics";
    document.getElementById("w_elect_val_1").value = "B2";
    document.getElementById("w_elect_name_2").value = "Chemistry";
    document.getElementById("w_elect_val_2").value = "B3";
    document.getElementById("wassce_programme").value = "Computer Science & Engineering";
  } else if (type === 'business') {
    document.getElementById("w_core_eng").value = "B2";
    document.getElementById("w_core_math").value = "B2";
    document.getElementById("w_core_sci").value = "C4";
    document.getElementById("w_core_soc").value = "B2";
    document.getElementById("w_elect_name_0").value = "Financial Accounting";
    document.getElementById("w_elect_val_0").value = "B2";
    document.getElementById("w_elect_name_1").value = "Cost Accounting";
    document.getElementById("w_elect_val_1").value = "B3";
    document.getElementById("w_elect_name_2").value = "Economics";
    document.getElementById("w_elect_val_2").value = "B3";
    document.getElementById("wassce_programme").value = "Business, Finance & Law";
  } else if (type === 'remedial') {
    document.getElementById("w_core_eng").value = "B3";
    document.getElementById("w_core_math").value = "D7";
    document.getElementById("w_core_sci").value = "C4";
    document.getElementById("w_core_soc").value = "B2";
    document.getElementById("w_elect_name_0").value = "Elective Mathematics";
    document.getElementById("w_elect_val_0").value = "C4";
    document.getElementById("w_elect_name_1").value = "Economics";
    document.getElementById("w_elect_val_1").value = "B3";
    document.getElementById("w_elect_name_2").value = "Geography";
    document.getElementById("w_elect_val_2").value = "C4";
    document.getElementById("wassce_programme").value = "Business, Finance & Law";
  } else if (type === 'weak') {
    document.getElementById("w_core_eng").value = "D7";
    document.getElementById("w_core_math").value = "E8";
    document.getElementById("w_core_sci").value = "D7";
    document.getElementById("w_core_soc").value = "E8";
    document.getElementById("w_elect_name_0").value = "Government";
    document.getElementById("w_elect_val_0").value = "D7";
    document.getElementById("w_elect_name_1").value = "History";
    document.getElementById("w_elect_val_1").value = "E8";
    document.getElementById("w_elect_name_2").value = "Literature in English";
    document.getElementById("w_elect_val_2").value = "F9";
    document.getElementById("wassce_programme").value = "Arts, Humanities & Social Sciences";
  }
  calculateLiveWassceAggregate();
}

function shareDossierWhatsApp() {
  if (!currentAnalysis || !currentAnalysis.whatsapp_share_text) {
    showAdvisorBanner("Please run an evaluation first to share your results on WhatsApp.", "error");
    return;
  }
  const url = "https://api.whatsapp.com/send?text=" + encodeURIComponent(currentAnalysis.whatsapp_share_text);
  window.open(url, "_blank");
}

function renderPreviewLimitBanner(analysis, examType) {
  const limitBanner = document.getElementById("preview_limit_banner");
  const unlockedBanner = document.getElementById("unlocked_celebration_banner");
  const pricingSection = document.getElementById("pricing_decoy_section");

  if (analysis.preview_limit_reached) {
    if (limitBanner) {
      limitBanner.style.display = "block";
      const totalCount = analysis.total_institutions_count || (examType === "BECE" ? 10 : 12);
      const titleEl = document.getElementById("preview_limit_title");
      if (titleEl) {
        titleEl.innerText = `Free Preview Limit Reached (1 of ${totalCount} Institutions Revealed)`;
      }
      const descEl = document.getElementById("preview_limit_desc");
      if (descEl) {
        if (examType === "BECE") {
          descEl.innerHTML = `Under official GES CSSPS regulations, relying on just 1 school is the #1 reason candidates miss automated placement. To safeguard your academic future, unlock the remaining <strong>9 institutions</strong>, exact admission probabilities, and the official <strong>CSSPS 6-School Selection Sequence</strong>.`;
        } else {
          descEl.innerHTML = `Under official GTEC university admission regulations, applying blindly without verified cut-offs is why students waste hundreds of cedis on vouchers. Unlock all <strong>12 university &amp; technical programmes</strong> with verified departmental cut-offs.`;
        }
      }
    }
    if (unlockedBanner) unlockedBanner.style.display = "none";
    if (pricingSection) pricingSection.style.display = "block";
  } else {
    if (limitBanner) limitBanner.style.display = "none";
    if (unlockedBanner) unlockedBanner.style.display = "block";
    if (pricingSection) pricingSection.style.display = "none";
  }
}

function renderCsspsChoiceMatrix(analysis) {
  const section = document.getElementById("cssps_matrix_section");
  const tbody = document.getElementById("cssps_matrix_tbody");
  if (!section || !tbody) return;

  if (analysis.exam_type !== "BECE" || !analysis.cssps_choice_matrix || analysis.cssps_choice_matrix.length === 0) {
    section.style.display = "none";
    return;
  }

  section.style.display = "block";
  tbody.innerHTML = analysis.cssps_choice_matrix.map(c => {
    const cat = c.ges_category || c.category || "";
    const school = c.recommended_school || c.school_name || "";
    const role = c.strategic_role || c.role || "";
    const rule = c.placement_rule || c.quota_rule || "";
    const prob = (c.admission_probability_percent !== undefined) ? c.admission_probability_percent : (c.probability_percent || 0);

    let catBadgeColor = cat.includes("Cat A") || cat.includes("Category A") ? "background: #fef3c7; color: #92400e; border: 1px solid #fde68a;" :
      (cat.includes("Cat B") || cat.includes("Category B") ? "background: #eff6ff; color: #1d4ed8; border: 1px solid #bfdbfe;" :
      (cat.includes("Cat C") || cat.includes("Category C") ? "background: #f0fdf4; color: #166534; border: 1px solid #86efac;" :
      "background: #f8fafc; color: var(--text-main); border: 1px solid var(--border-subtle);"));

    if (c.is_locked) {
      return `
        <tr style="border-bottom: 1px solid var(--border-subtle); background: #fafafa;">
          <td style="padding: 12px; font-weight: 900; color: var(--text-main);">Choice ${c.choice_number}</td>
          <td style="padding: 12px;"><span style="font-size: 0.75rem; font-weight: 800; padding: 2px 8px; border-radius: 999px; ${catBadgeColor}">${cat}</span></td>
          <td style="padding: 12px;">
            <div style="display: flex; align-items: center; gap: 8px;">
              <span style="filter: blur(4.5px); color: var(--text-muted); font-weight: 700; user-select: none;">Presbyterian Boys' / Achimota</span>
              <span style="font-size: 0.7rem; font-weight: 800; background: #fffbeb; color: #b45309; border: 1px solid #fde68a; padding: 2px 6px; border-radius: 4px;">🔒 Master Dossier Exclusive</span>
            </div>
          </td>
          <td style="padding: 12px; color: var(--text-muted); font-size: 0.8rem;">${role}</td>
          <td style="padding: 12px; color: var(--text-dim); font-size: 0.78rem;">${rule}</td>
          <td style="padding: 12px; text-align: right;"><button type="button" onclick="scrollToPricingTable()" style="background: none; border: none; color: #b45309; font-size: 0.75rem; font-weight: 800; text-decoration: underline; cursor: pointer;">Unlock &rarr;</button></td>
        </tr>
      `;
    }

    let probColor = prob >= 80 ? "#16a34a" : (prob >= 60 ? "#d97706" : "#2563eb");
    return `
      <tr style="border-bottom: 1px solid var(--border-subtle);">
        <td style="padding: 12px; font-weight: 900; color: var(--text-main);">Choice ${c.choice_number}</td>
        <td style="padding: 12px;"><span style="font-size: 0.75rem; font-weight: 800; padding: 2px 8px; border-radius: 999px; ${catBadgeColor}">${cat}</span></td>
        <td style="padding: 12px; font-weight: 800; color: var(--text-main);">${school}</td>
        <td style="padding: 12px; color: var(--text-muted); font-size: 0.8rem;">${role}</td>
        <td style="padding: 12px; color: var(--text-dim); font-size: 0.78rem;">${rule}</td>
        <td style="padding: 12px; text-align: right; font-weight: 900; color: ${probColor};">${prob}% Chance</td>
      </tr>
    `;
  }).join("");
}

function renderDecoyPricingTable(analysis) {
  const pricing = document.getElementById("pricing_decoy_section");
  if (pricing && analysis.is_unlocked) {
    pricing.style.display = "none";
  }
}

function scrollToPricingTable() {
  const el = document.getElementById("pricing_decoy_section");
  if (el) el.scrollIntoView({ behavior: "smooth" });
}

function selectCheckoutNet(netCode, btn) {
  selectedPaymentNet = netCode;
  document.querySelectorAll(".net-btn").forEach(b => {
    b.classList.remove("selected-net");
    b.setAttribute("aria-pressed", "false");
  });
  if (btn) {
    btn.classList.add("selected-net");
    btn.setAttribute("aria-pressed", "true");
  }
}

function openAdvisoryCheckoutModal(tierCode) {
  selectedAdvisoryTier = tierCode || "TIER_HERO";
  const modal = document.getElementById("advisory_checkout_modal");
  const titleEl = document.getElementById("checkout_tier_title");
  const priceEl = document.getElementById("checkout_tier_price");
  const simBtn = document.getElementById("btn_advisory_sandbox_approve");

  const label = ADVISORY_TIER_LABELS[selectedAdvisoryTier] || "Full Placement Report";
  const price = ADVISORY_PRICES[selectedAdvisoryTier] || 15.0;
  if (titleEl) titleEl.innerText = label;
  if (priceEl) priceEl.innerText = `Price: ${formatGhs(price)} (One-time Access)`;
  if (simBtn) simBtn.style.display = "none";

  setAdvisoryModalError("");
  const formEl = document.getElementById("advisory_step_form");
  const otpEl = document.getElementById("advisory_step_otp");
  if (formEl) formEl.style.display = "block";
  if (otpEl) otpEl.style.display = "none";

  const confirmBtn = document.getElementById("btn_confirm_checkout");
  if (confirmBtn) {
    confirmBtn.disabled = false;
    confirmBtn.innerText = "Pay with Mobile Money or Card";
  }

  if (modal) {
    modal.style.display = "flex";
    modal.setAttribute("aria-hidden", "false");
    const phoneInput = document.getElementById("checkout_phone");
    if (phoneInput) setTimeout(() => phoneInput.focus(), 50);
  }
}

function closeAdvisoryCheckoutModal() {
  stopAdvisoryPolling();
  const modal = document.getElementById("advisory_checkout_modal");
  if (modal) {
    modal.style.display = "none";
    modal.setAttribute("aria-hidden", "true");
  }
  setAdvisoryModalError("");
  if (advisoryOtpInterval) {
    clearInterval(advisoryOtpInterval);
    advisoryOtpInterval = null;
  }
}

function startAdvisoryOtpTimer() {
  if (advisoryOtpInterval) {
    clearInterval(advisoryOtpInterval);
    advisoryOtpInterval = null;
  }
  advisoryOtpCountdown = 30;
  const btnResend = document.getElementById("btn_advisory_resend_otp");
  const countSpan = document.getElementById("advisory_otp_resend_countdown");
  if (btnResend) {
    btnResend.disabled = true;
    btnResend.style.opacity = "0.5";
    btnResend.style.cursor = "not-allowed";
  }
  if (countSpan) {
    countSpan.style.display = "inline";
    countSpan.textContent = `(Resend in ${advisoryOtpCountdown}s)`;
  }
  advisoryOtpInterval = setInterval(() => {
    advisoryOtpCountdown--;
    if (advisoryOtpCountdown <= 0) {
      clearInterval(advisoryOtpInterval);
      advisoryOtpInterval = null;
      if (btnResend) {
        btnResend.disabled = false;
        btnResend.style.opacity = "1";
        btnResend.style.cursor = "pointer";
      }
      if (countSpan) countSpan.style.display = "none";
    } else {
      if (countSpan) countSpan.textContent = `(Resend in ${advisoryOtpCountdown}s)`;
    }
  }, 1000);
}

function showAdvisoryOtpPrompt(orderData) {
  activeAdvisoryOrderData = orderData;
  document.getElementById("advisory_step_form").style.display = "none";
  document.getElementById("advisory_step_otp").style.display = "block";
  const phoneEl = document.getElementById("advisory_otp_phone");
  if (phoneEl) {
    phoneEl.textContent = (orderData.order && orderData.order.customer_phone) || document.getElementById("checkout_phone").value.trim();
  }
  const inp = document.getElementById("advisory_otp_input");
  if (inp) {
    inp.value = "";
    setTimeout(() => inp.focus(), 250);
  }
  const errEl = document.getElementById("advisory_otp_err");
  if (errEl) errEl.style.display = "none";
  startAdvisoryOtpTimer();
}

function cancelAdvisoryOtp() {
  if (advisoryOtpInterval) {
    clearInterval(advisoryOtpInterval);
    advisoryOtpInterval = null;
  }
  document.getElementById("advisory_step_otp").style.display = "none";
  document.getElementById("advisory_step_form").style.display = "block";
  const btn = document.getElementById("btn_confirm_checkout");
  if (btn) {
    btn.disabled = false;
    btn.innerText = "Pay with Mobile Money or Card";
  }
}

async function submitAdvisoryOtp() {
  const inp = document.getElementById("advisory_otp_input");
  const errEl = document.getElementById("advisory_otp_err");
  const btn = document.getElementById("btn_advisory_submit_otp");
  const otp = (inp ? inp.value : "").trim();
  if (!otp || otp.length < 4) {
    if (errEl) {
      errEl.textContent = "Please enter the 6-digit code sent to your phone.";
      errEl.style.display = "block";
    }
    return;
  }
  if (errEl) errEl.style.display = "none";
  if (btn) {
    btn.disabled = true;
    btn.innerText = "Verifying Code...";
  }
  try {
    const res = await fetch("/api/orders/submit-otp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        order_reference: activeAdvisoryOrderData.order_reference,
        otp: otp
      })
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      if (errEl) {
        errEl.textContent = data.message || "Invalid code. Please try again.";
        errEl.style.display = "block";
      }
      if (btn) {
        btn.disabled = false;
        btn.innerText = "Confirm Code & Send Payment Prompt \u2192";
      }
      return;
    }
    // Verified!
    document.getElementById("advisory_step_otp").style.display = "none";
    document.getElementById("advisory_step_form").style.display = "block";
    const confirmBtn = document.getElementById("btn_confirm_checkout");
    if (confirmBtn) {
      confirmBtn.innerText = "Code verified! Approve prompt on your phone...";
      confirmBtn.disabled = true;
    }
    startAdvisoryPolling(activeAdvisoryOrderData);
  } catch (e) {
    if (errEl) {
      errEl.textContent = "Network error: " + e.message;
      errEl.style.display = "block";
    }
    if (btn) {
      btn.disabled = false;
      btn.innerText = "Confirm Code & Send Payment Prompt \u2192";
    }
  }
}

async function resendAdvisoryOtp() {
  const errEl = document.getElementById("advisory_otp_err");
  try {
    const res = await fetch("/api/orders/resend-otp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        order_reference: activeAdvisoryOrderData.order_reference
      })
    });
    const data = await res.json();
    if (errEl) {
      errEl.style.color = "#166534";
      errEl.textContent = data.message || "A new verification code has been sent.";
      errEl.style.display = "block";
    }
    startAdvisoryOtpTimer();
  } catch (e) {
    if (errEl) {
      errEl.style.color = "#dc2626";
      errEl.textContent = "Failed to resend code: " + e.message;
      errEl.style.display = "block";
    }
  }
}

function startAdvisoryPolling(orderData) {
  stopAdvisoryPolling();
  advisoryIsPolling = true;
  let attempts = 0;
  advisoryPoller = setInterval(async () => {
    if (!advisoryIsPolling) return;
    attempts++;
    if (attempts > 120) {
      stopAdvisoryPolling();
      const btn = document.getElementById("btn_confirm_checkout");
      if (btn) {
        btn.disabled = false;
        btn.innerText = "Pay with Mobile Money or Card";
      }
      setAdvisoryModalError("Payment check timed out. If you already paid, enter your ADV-... code from SMS to unlock.");
      return;
    }
    try {
      const vRes = await fetch("/api/advisor/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          order_reference: orderData.order_reference,
          provider: "PAYSTACK"
        })
      });
      const vData = await vRes.json();
      if (vRes.ok && vData.success) {
        stopAdvisoryPolling();
        activeUnlockCode = vData.unlock_code;
        activeAdvisoryTier = vData.tier;
        closeAdvisoryCheckoutModal();
        showAdvisorBanner(`Payment confirmed! Your ${ADVISORY_TIER_LABELS[vData.tier] || "report"} has been unlocked.`, "success");
        refreshAnalysisWithTier(activeAdvisoryTier, activeUnlockCode);
      }
    } catch (e) {
      // Quiet retry while waiting for handset approval
    }
  }, 3000);
}

async function approveAdvisorySandboxPayment() {
  if (!activeAdvisoryOrderData || !activeAdvisoryOrderData.order_reference) return;
  const simBtn = document.getElementById("btn_advisory_sandbox_approve");
  if (simBtn) {
    simBtn.disabled = true;
    simBtn.innerText = "Approving sandbox order...";
  }
  try {
    const res = await fetch("/api/advisor/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        order_reference: activeAdvisoryOrderData.order_reference,
        provider: "MOMO_SIMULATOR"
      })
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.detail || data.message || "Sandbox verification failed.");
    }
    stopAdvisoryPolling();
    activeUnlockCode = data.unlock_code;
    activeAdvisoryTier = data.tier;
    closeAdvisoryCheckoutModal();
    showAdvisorBanner(`Sandbox payment confirmed! Your ${ADVISORY_TIER_LABELS[data.tier] || "report"} is unlocked.`, "success");
    refreshAnalysisWithTier(activeAdvisoryTier, activeUnlockCode);
  } catch (err) {
    setAdvisoryModalError("Sandbox confirmation error: " + err.message);
    if (simBtn) {
      simBtn.disabled = false;
      simBtn.innerText = "Approve Test Payment (Sandbox)";
    }
  }
}

async function executeAdvisoryPayment() {
  setAdvisoryModalError("");
  const phoneInput = document.getElementById("checkout_phone");
  const phone = (phoneInput ? phoneInput.value : "").trim();
  const cleanPhone = phone.replace(/\D/g, "");
  if (cleanPhone.length < 9) {
    setAdvisoryModalError("Please enter a valid 10-digit Ghana phone number (e.g., 024 123 4567).");
    if (phoneInput) phoneInput.focus();
    return;
  }

  const btn = document.getElementById("btn_confirm_checkout");
  const simBtn = document.getElementById("btn_advisory_sandbox_approve");
  const origText = "Pay with Mobile Money or Card";
  btn.disabled = true;
  btn.innerText = "Securing order...";
  if (simBtn) simBtn.style.display = "none";

  try {
    const orderRes = await fetch("/api/advisor/order", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tier: selectedAdvisoryTier,
        customer_phone: phone,
        payment_method: selectedPaymentNet
      })
    });
    const orderData = await orderRes.json();
    if (!orderRes.ok || !orderData.success) {
      throw new Error(orderData.message || orderData.detail || "Failed to initiate payment.");
    }
    activeAdvisoryOrderData = orderData;

    if (orderData.requires_otp || (orderData.charge_substatus === "send_otp")) {
      btn.disabled = false;
      btn.innerText = origText;
      showAdvisoryOtpPrompt(orderData);
      return;
    }

    if (orderData.is_live === false && simBtn) {
      simBtn.style.display = "block";
      simBtn.disabled = false;
      simBtn.innerText = "Approve Test Payment (Sandbox)";
    }

    const paystackKey = orderData.paystack_public_key;
    if (orderData.charge_status) {
      btn.innerText = "Prompt sent to your phone! Waiting for approval...";
    } else if (orderData.is_live === false) {
      btn.innerText = "Order ready (use Sandbox button below to test)";
    } else {
      btn.innerText = "Opening secure gateway...";
    }

    if (orderData.is_live !== false || orderData.charge_status) {
      startAdvisoryPolling(orderData);
    }

    if (paystackKey && orderData.is_live !== false && !orderData.charge_status && window.ensurePaystackInlineLoaded) {
      await window.ensurePaystackInlineLoaded();
    }

    if (paystackKey && orderData.is_live !== false && typeof PaystackPop !== "undefined" && !orderData.charge_status) {
      const handler = PaystackPop.setup({
        key: paystackKey,
        email: `buyer_${orderData.order_reference.toLowerCase().replace(/[^a-z0-9]/g, "")}@checkerpay.gh`,
        amount: Math.round(orderData.amount * 100),
        currency: "GHS",
        ref: orderData.order_reference,
        channels: ["mobile_money", "card"],
        metadata: {
          custom_fields: [
            { display_name: "Customer Phone", variable_name: "customer_phone", value: phone },
            { display_name: "Tier", variable_name: "tier", value: selectedAdvisoryTier }
          ]
        },
        callback: async function(response) {
          stopAdvisoryPolling();
          btn.innerText = "Confirming payment...";
          try {
            const verifyRes = await fetch("/api/advisor/verify", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                order_reference: response.reference,
                provider: "PAYSTACK"
              })
            });
            const verifyData = await verifyRes.json();
            if (!verifyRes.ok || !verifyData.success) {
              throw new Error(verifyData.detail || "Payment verification failed.");
            }
            activeUnlockCode = verifyData.unlock_code;
            activeAdvisoryTier = verifyData.tier;
            closeAdvisoryCheckoutModal();
            showAdvisorBanner(`Payment confirmed! Your ${ADVISORY_TIER_LABELS[verifyData.tier] || "report"} has been unlocked.`, "success");
            refreshAnalysisWithTier(activeAdvisoryTier, activeUnlockCode);
          } catch (vErr) {
            setAdvisoryModalError("Payment confirmation error: " + vErr.message);
          } finally {
            btn.disabled = false;
            btn.innerText = origText;
          }
        },
        onClose: function() {
          // Keep background polling running while user approves on handset
        }
      });
      handler.openIframe();
    }
  } catch (err) {
    setAdvisoryModalError("Checkout error: " + err.message);
    btn.disabled = false;
    btn.innerText = origText;
  }
}

function applyUnlockCode() {
  const input = document.getElementById("advisor_unlock_code_input");
  const statusEl = document.getElementById("advisor_unlock_code_status");
  const code = (input ? input.value : "").trim();
  if (!code) {
    if (statusEl) {
      statusEl.style.color = "#b91c1c";
      statusEl.textContent = "Please enter your ADV-... unlock code from SMS.";
      statusEl.style.display = "block";
    }
    return;
  }
  activeUnlockCode = code;
  if (statusEl) {
    statusEl.style.color = "#047857";
    statusEl.textContent = "Code saved. Run or refresh your check to unlock paid report features.";
    statusEl.style.display = "block";
  }
  const resultsVisible = document.getElementById("results_section")?.style.display === "block";
  if (resultsVisible) {
    refreshAnalysisWithTier(activeAdvisoryTier || "TIER_HERO", code);
  }
}

function refreshAnalysisWithTier(tier, unlockCode) {
  if (currentExamTab === "BECE") {
    submitBeceAnalysis(tier, unlockCode);
  } else if (currentExamTab === "WASSCE") {
    submitWassceAnalysis(tier, unlockCode);
  }
}

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    const chk = document.getElementById("advisory_checkout_modal");
    if (chk && chk.style.display === "flex") closeAdvisoryCheckoutModal();
    const dos = document.getElementById("dossier_modal");
    if (dos && dos.style.display === "flex" && typeof closeDossierModal === "function") closeDossierModal();
  }
});

document.addEventListener("DOMContentLoaded", () => {
  const chk = document.getElementById("advisory_checkout_modal");
  if (chk) {
    chk.addEventListener("click", (e) => {
      if (e.target === chk) closeAdvisoryCheckoutModal();
    });
  }
  const dos = document.getElementById("dossier_modal");
  if (dos) {
    dos.addEventListener("click", (e) => {
      if (e.target === dos && typeof closeDossierModal === "function") closeDossierModal();
    });
  }
});
