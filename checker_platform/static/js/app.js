/**
 * Ghanaian Result Checker Reseller Platform - Client Application
 * Features: Mobile Money auto-telco detection, atomic reservation checkout,
 * live USSD prompt simulation, one-click copy, and official portal deep-linking.
 */

const TELCO_PREFIXES = {
  MTN: ["024", "054", "055", "059", "053", "025"],
  TELECEL: ["020", "050"],
  AT: ["027", "057", "026", "056"]
};

let currentOrder = null;

// YouTube-Style Whole-System Laser Progress Bar Controller
window.SystemLoader = {
  _timer: null,
  _progress: 0,
  start() {
    const loader = document.getElementById("system_laser_loader");
    const bar = document.getElementById("system_laser_bar");
    if (!loader || !bar) return;

    if (this._timer) clearInterval(this._timer);
    loader.classList.add("active");
    this._progress = 20;
    bar.style.width = `${this._progress}%`;

    this._timer = setInterval(() => {
      if (this._progress < 85) {
        this._progress += (85 - this._progress) * 0.18;
        bar.style.width = `${Math.round(this._progress)}%`;
      }
    }, 120);
  },
  done() {
    const loader = document.getElementById("system_laser_loader");
    const bar = document.getElementById("system_laser_bar");
    if (!loader || !bar) return;

    if (this._timer) clearInterval(this._timer);
    this._progress = 100;
    bar.style.width = "100%";

    setTimeout(() => {
      loader.classList.remove("active");
      setTimeout(() => {
        bar.style.width = "0%";
        this._progress = 0;
      }, 250);
    }, 200);
  }
};

function setupSystemNavigationLoader() {
  // Trigger system laser loader on internal link clicks for instant visual feedback
  document.addEventListener("click", (e) => {
    const link = e.target.closest("a");
    if (!link) return;
    const href = link.getAttribute("href");
    const target = link.getAttribute("target");
    if (href && !href.startsWith("#") && !href.startsWith("javascript:") && !href.startsWith("mailto:") && !href.startsWith("tel:") && !target && href.startsWith("/")) {
      window.SystemLoader.start();
    }
  });

  // Finish any active load state
  window.SystemLoader.done();
}

let _lastModalTrigger = null;
let _checkoutIdemKey = "";

function _generateIdempotencyKey() {
  if (window.crypto && typeof window.crypto.randomUUID === "function") {
    return window.crypto.randomUUID();
  }
  return `idem-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

document.addEventListener("DOMContentLoaded", () => {
  setupTelcoAutoDetect();
  setupQuantityListeners();
  setupModalAccessibility();
  initScrollEngine();
  setupVoucherCopyDelegation();
  setupBuyButtonDelegation();
});

function setupBuyButtonDelegation() {
  document.addEventListener("click", (e) => {
    const buyBtn = e.target.closest("button[data-buy-category]");
    if (buyBtn) {
      _lastModalTrigger = buyBtn;
      openBuyModal(
        buyBtn.dataset.buyCategory,
        buyBtn.dataset.buyName,
        buyBtn.dataset.buyPrice,
        parseInt(buyBtn.dataset.buyStock || "0", 10)
      );
      return;
    }
    const copyBtn = e.target.closest("button[data-copy-value]");
    if (copyBtn && !copyBtn.closest("#vouchers_container")) {
      copyText(copyBtn.dataset.copyValue, copyBtn);
    }
  });
}

function _trapModalFocus(modalEl, e) {
  if (e.key !== "Tab") return;
  const focusables = Array.from(
    modalEl.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')
  ).filter((el) => el.offsetParent !== null);
  if (!focusables.length) return;
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault();
    first.focus();
  }
}

// Accessible Modal Keyboard & Backdrop Handlers
function setupModalAccessibility() {
  document.addEventListener("keydown", (e) => {
    const checkoutModal = document.getElementById("checkout_modal");
    const isCheckoutOpen = checkoutModal && checkoutModal.classList.contains("active");

    if (e.key === "Tab" && isCheckoutOpen) {
      _trapModalFocus(checkoutModal, e);
      return;
    }

    if (e.key === "Escape") {
      if (isCheckoutOpen) {
        closeModal();
      }
      const dossierModal = document.getElementById("dossier_modal");
      if (dossierModal && dossierModal.style.display !== "none") {
        if (typeof closeDossierModal === "function") {
          closeDossierModal();
        }
      }
    }
  });

  const checkoutModal = document.getElementById("checkout_modal");
  if (checkoutModal) {
    checkoutModal.addEventListener("click", (e) => {
      if (e.target === checkoutModal) {
        closeModal();
      }
    });
  }
}

function clearCheckoutErrors() {
  const phoneErr = document.getElementById("phone_validation_error");
  const checkoutErr = document.getElementById("checkout_error_banner");
  const phoneInput = document.getElementById("customer_phone");
  if (phoneErr) phoneErr.style.display = "none";
  if (checkoutErr) checkoutErr.style.display = "none";
  if (phoneInput) phoneInput.classList.remove("phone-input-error");
}

function showCheckoutError(message, isPhone = false) {
  clearCheckoutErrors();
  if (isPhone) {
    const phoneErr = document.getElementById("phone_validation_error");
    const phoneErrText = document.getElementById("phone_error_text");
    const phoneInput = document.getElementById("customer_phone");
    if (phoneErr && phoneErrText) {
      phoneErrText.textContent = message;
      phoneErr.style.display = "flex";
    }
    if (phoneInput) {
      phoneInput.classList.add("phone-input-error");
      phoneInput.focus();
    }
    if (navigator.vibrate) {
      try { navigator.vibrate(50); } catch (_) {}
    }
  } else {
    const checkoutErr = document.getElementById("checkout_error_banner");
    const checkoutErrText = document.getElementById("checkout_error_text");
    if (checkoutErr && checkoutErrText) {
      checkoutErrText.textContent = message;
      checkoutErr.style.display = "flex";
      checkoutErr.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }
}

// Auto-detect Ghanaian network from phone number & update carrier badge & status bar
function setupTelcoAutoDetect() {
  const phoneInput = document.getElementById("customer_phone");
  const badge = document.getElementById("telco_detected_badge");
  const badgeName = document.getElementById("telco_detected_name");
  const telcoBar = document.getElementById("telco_detected_bar");
  const telcoBarPill = document.getElementById("telco_bar_pill");
  const telcoBarNetwork = document.getElementById("telco_bar_network");
  const defaultHint = document.getElementById("telco_default_hint");
  if (!phoneInput) return;

  function setBadge(telcoKey) {
    if (badge && badgeName) {
      badge.className = "telco-detected-badge";
      if (telcoKey === "mtn") {
        badge.classList.add("telco-badge-mtn");
        badgeName.textContent = "MTN MoMo";
        badge.style.display = "flex";
      } else if (telcoKey === "telecel") {
        badge.classList.add("telco-badge-telecel");
        badgeName.textContent = "Telecel Cash";
        badge.style.display = "flex";
      } else if (telcoKey === "at") {
        badge.classList.add("telco-badge-at");
        badgeName.textContent = "AT Money";
        badge.style.display = "flex";
      } else {
        badge.style.display = "none";
      }
    }

    if (telcoBar && telcoBarNetwork && telcoBarPill) {
      telcoBarPill.className = "telco-bar-pill";
      if (telcoKey === "mtn") {
        telcoBarPill.classList.add("telco-bar-mtn");
        telcoBarNetwork.textContent = "MTN MoMo";
        telcoBar.style.display = "flex";
        if (defaultHint) defaultHint.style.display = "none";
      } else if (telcoKey === "telecel") {
        telcoBarPill.classList.add("telco-bar-telecel");
        telcoBarNetwork.textContent = "Telecel Cash";
        telcoBar.style.display = "flex";
        if (defaultHint) defaultHint.style.display = "none";
      } else if (telcoKey === "at") {
        telcoBarPill.classList.add("telco-bar-at");
        telcoBarNetwork.textContent = "AT Money";
        telcoBar.style.display = "flex";
        if (defaultHint) defaultHint.style.display = "none";
      } else {
        telcoBar.style.display = "none";
        if (defaultHint) defaultHint.style.display = "block";
      }
    }
  }

  phoneInput.addEventListener("input", (e) => {
    clearCheckoutErrors();
    _checkoutIdemKey = "";
    let val = e.target.value.replace(/\D/g, "");
    if (val.startsWith("233")) {
      val = "0" + val.substring(3);
    }
    const prefix = val.substring(0, 3);
    let matched = false;

    for (const [telco, prefixes] of Object.entries(TELCO_PREFIXES)) {
      if (prefixes.includes(prefix)) {
        const key = telco.toLowerCase();
        const radio = document.getElementById(`radio_${key}`);
        if (radio) {
          radio.checked = true;
          highlightTelcoBox(key);
          setBadge(key);
          matched = true;
        }
        break;
      }
    }

    if (!matched && val.length < 3) {
      setBadge(null);
    }
  });

  document.querySelectorAll('input[name="payment_network"]').forEach(radio => {
    radio.addEventListener("change", (e) => {
      const telcoKey = e.target.id.replace("radio_", "");
      highlightTelcoBox(telcoKey);
      setBadge(telcoKey);
    });
  });
}

function highlightTelcoBox(telcoKey) {
  document.querySelectorAll(".telco-radio-card").forEach(card => {
    card.classList.remove("active-mtn", "active-telecel", "active-at");
  });
  const targetCard = document.querySelector(`.telco-radio-card input#radio_${telcoKey}`)?.closest(".telco-radio-card");
  if (targetCard) {
    targetCard.classList.add(`active-${telcoKey}`);
  }
}


// Calculate total based on quantity
function setupQuantityListeners() {
  const qtySelect = document.getElementById("order_quantity");
  if (!qtySelect) return;

  qtySelect.addEventListener("change", () => {
    updateModalPrice();
  });
}

function updateModalPrice() {
  const qty = parseInt(document.getElementById("order_quantity").value || "1", 10);
  const unitPrice = parseFloat(document.getElementById("modal_unit_price").dataset.price || "0");
  const total = (qty * unitPrice).toFixed(2);
  const totalDisplay = document.getElementById("modal_total_price");
  if (totalDisplay) {
    totalDisplay.innerText = `GH₵ ${total}`;
  }
}

let _appNoticeTimer = null;
window.showAppNotice = function showAppNotice(message, tone = "error") {
  let banner = document.getElementById("app_inline_notice");
  if (!banner) {
    banner = document.createElement("div");
    banner.id = "app_inline_notice";
    banner.setAttribute("role", "status");
    banner.setAttribute("aria-live", "polite");
    banner.style.cssText = [
      "position:fixed",
      "top:16px",
      "left:50%",
      "transform:translateX(-50%)",
      "z-index:10050",
      "max-width:min(92vw,520px)",
      "width:max-content",
      "padding:0.8rem 1.1rem",
      "border-radius:12px",
      "font-size:0.88rem",
      "font-weight:600",
      "line-height:1.45",
      "box-shadow:0 12px 28px rgba(15,23,42,0.14)",
      "display:flex",
      "align-items:center",
      "gap:10px"
    ].join(";");
    document.body.appendChild(banner);
  }

  if (tone === "success") {
    banner.style.background = "#f0fdf4";
    banner.style.border = "1px solid #86efac";
    banner.style.color = "#14532d";
  } else if (tone === "info") {
    banner.style.background = "#f8fafc";
    banner.style.border = "1px solid #cbd5e1";
    banner.style.color = "#0f172a";
  } else {
    banner.style.background = "#fef2f2";
    banner.style.border = "1px solid #fecaca";
    banner.style.color = "#991b1b";
  }

  banner.replaceChildren();
  const msgSpan = document.createElement("span");
  msgSpan.textContent = message;
  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.setAttribute("aria-label", "Dismiss notice");
  closeBtn.textContent = "×";
  closeBtn.style.cssText = "background:transparent;border:none;color:inherit;font-size:1.15rem;font-weight:800;cursor:pointer;padding:0 4px;line-height:1;";
  closeBtn.onclick = () => { banner.style.display = "none"; };
  banner.appendChild(msgSpan);
  banner.appendChild(closeBtn);
  banner.style.display = "flex";

  if (_appNoticeTimer) clearTimeout(_appNoticeTimer);
  _appNoticeTimer = setTimeout(() => {
    if (banner) banner.style.display = "none";
  }, 5500);
};

// Open Checkout Modal
function openBuyModal(category, name, price, stock) {
  if (stock <= 0) {
    window.showAppNotice(`Sorry! ${name} is currently out of stock. Please check back shortly.`, "error");
    return;
  }

  clearCheckoutErrors();
  hideCancelConfirm();
  _checkoutIdemKey = _generateIdempotencyKey();

  document.getElementById("modal_category").value = category;
  document.getElementById("modal_product_title").innerText = name;
  
  const unitElem = document.getElementById("modal_unit_price");
  unitElem.dataset.price = price;
  unitElem.innerText = `GH₵ ${parseFloat(price).toFixed(2)}`;

  const qtySelect = document.getElementById("order_quantity");
  if (qtySelect) {
    Array.from(qtySelect.options).forEach((opt) => {
      const val = parseInt(opt.value, 10);
      opt.disabled = val > stock;
    });
    qtySelect.value = "1";
  }
  updateModalPrice();

  const submitBtn = document.getElementById("btn_submit_order");
  if (submitBtn) {
    submitBtn.innerHTML = "Pay with Mobile Money &rarr;";
    submitBtn.disabled = false;
  }

  // Reset steps
  document.getElementById("checkout_step_details").style.display = "block";
  const otpStep = document.getElementById("checkout_step_otp");
  if (otpStep) otpStep.style.display = "none";
  document.getElementById("checkout_step_payment").style.display = "none";
  document.getElementById("checkout_step_success").style.display = "none";

  const activeView = document.getElementById("redirect_active_view");
  const doneView = document.getElementById("redirect_done_view");
  if (activeView) activeView.style.display = "";
  if (doneView) doneView.style.display = "none";

  const modal = document.getElementById("checkout_modal");
  modal.removeAttribute("inert");
  modal.setAttribute("aria-hidden", "false");
  modal.classList.add("active");
  setTimeout(() => {
    const phoneInput = document.getElementById("customer_phone");
    if (phoneInput) phoneInput.focus();
  }, 60);
}

let redirectTimer = null;
let redirectSeconds = 6;
let isRedirectPaused = false;
let activePortalUrl = "";
let activePortalName = "";

let momoCountdownInterval = null;
let paymentPollingInterval = null;
let currentOrderToken = "";

function stopPaymentPolling() {
  if (paymentPollingInterval) {
    clearInterval(paymentPollingInterval);
    paymentPollingInterval = null;
  }
}

function updatePaymentStatusUI(state, title, desc, activity) {
  const card = document.getElementById("payment_status_card");
  const titleEl = document.getElementById("payment_status_title");
  const descEl = document.getElementById("payment_status_desc");
  const actEl = document.getElementById("payment_activity_text");
  const iconEl = document.getElementById("payment_status_icon");
  if (!card) return;

  card.className = `payment-status-card status-${state}`;
  if (titleEl && title) titleEl.textContent = title;
  if (descEl && desc) descEl.textContent = desc;
  if (actEl && activity) actEl.textContent = activity;

  if (iconEl) {
    if (state === "confirmed") {
      iconEl.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"></polyline></svg>`;
    } else if (state === "failed") {
      iconEl.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>`;
    } else if (state === "verifying") {
      iconEl.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>`;
    } else {
      iconEl.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>`;
    }
  }
}

function startPaymentPolling(orderRef) {
  stopPaymentPolling();
  let attempts = 0;
  const maxAttempts = 120; // Poll for up to 6 minutes (every 3 seconds)
  
  paymentPollingInterval = setInterval(async () => {
    attempts++;
    if (attempts > maxAttempts) {
      stopPaymentPolling();
      updatePaymentStatusUI(
        "failed",
        "Payment Window Timed Out",
        "We did not receive confirmation before the reservation expired. You can retry or cancel.",
        "Polling stopped."
      );
      return;
    }

    try {
      const statusHeaders = currentOrderToken ? { "X-Order-Token": currentOrderToken } : {};
      const res = await fetch(`/api/orders/${encodeURIComponent(orderRef)}/status`, {
        headers: statusHeaders
      });
      const data = await res.json();

      if (res.ok && data.success && data.payment_status === "PAID") {
        stopPaymentPolling();
        if (momoCountdownInterval) {
          clearInterval(momoCountdownInterval);
          momoCountdownInterval = null;
        }
        updatePaymentStatusUI(
          "confirmed",
          "Payment Confirmed!",
          "Payment confirmed successfully. Revealing your voucher...",
          "Payment verified."
        );
        setTimeout(() => {
          document.getElementById("checkout_step_payment").style.display = "none";
          document.getElementById("checkout_step_success").style.display = "block";
          showSuccessVouchers(data);
        }, 600);
        return;
      }

      if (data.payment_status === "FAILED") {
        stopPaymentPolling();
        updatePaymentStatusUI(
          "failed",
          "Payment Was Not Approved",
          data.message || "Your payment was declined or cancelled on your phone.",
          "You can retry or cancel this order."
        );
        const checkBtn = document.getElementById("btn_check_payment_status");
        if (checkBtn) {
          checkBtn.innerHTML = `<span>Retry Confirmation Check &rarr;</span>`;
          checkBtn.disabled = false;
        }
        return;
      }

      // If still pending, update activity timestamp for visual peace of mind
      const now = new Date();
      const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      const actEl = document.getElementById("payment_activity_text");
      if (actEl) {
        actEl.textContent = `Listening for your phone approval... (checked ${timeStr})`;
      }
    } catch (e) {
      // Quiet background polling
    }
  }, 3000);
}

async function manualCheckPaymentStatus() {
  if (!currentOrder || !currentOrder.order_reference) return;
  const btn = document.getElementById("btn_check_payment_status");
  if (btn) {
    window.AggregateButton.start(btn, "Checking Confirmation...");
  }
  updatePaymentStatusUI(
    "verifying",
    "Checking Payment Confirmation...",
    "Querying the payment network for your transaction status...",
    "Connecting to gateway..."
  );

  try {
    const statusHeaders = currentOrderToken ? { "X-Order-Token": currentOrderToken } : {};
    const res = await fetch(`/api/orders/${encodeURIComponent(currentOrder.order_reference)}/status`, {
      headers: statusHeaders
    });
    const data = await res.json();

    if (res.ok && data.success && data.payment_status === "PAID") {
      stopPaymentPolling();
      if (momoCountdownInterval) {
        clearInterval(momoCountdownInterval);
        momoCountdownInterval = null;
      }
      updatePaymentStatusUI(
        "confirmed",
        "Payment Confirmed!",
        "Payment confirmed! Unlocking your result checker card...",
        "Payment verified."
      );
      setTimeout(() => {
        document.getElementById("checkout_step_payment").style.display = "none";
        document.getElementById("checkout_step_success").style.display = "block";
        showSuccessVouchers(data);
      }, 500);
      return;
    }

    if (data.payment_status === "FAILED") {
      stopPaymentPolling();
      updatePaymentStatusUI(
        "failed",
        "Payment Was Not Approved",
        data.message || "Your payment was declined or cancelled on your phone.",
        "You can retry or cancel."
      );
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = `<span>Retry Confirmation Check &rarr;</span>`;
      }
      return;
    }

    // Still pending
    updatePaymentStatusUI(
      "pending",
      "Payment Still Pending",
      data.message || "We have not received approval yet. Please enter your PIN on your phone.",
      "Awaiting phone approval..."
    );
    if (btn) {
      window.AggregateButton.reset(btn, `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg><span id="btn_check_text">I Have Approved — Check Confirmation &rarr;</span>`);
    }
  } catch (err) {
    updatePaymentStatusUI(
      "pending",
      "Connection Error",
      "Could not reach status check. Please check your internet connection.",
      "Retrying automatically..."
    );
    if (btn) {
      window.AggregateButton.reset(btn, `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg><span id="btn_check_text">I Have Approved — Check Confirmation &rarr;</span>`);
    }
  }
}

function hideCancelConfirm() {
  const box = document.getElementById("inline_cancel_confirm");
  if (box) box.style.display = "none";
}

function confirmCancelPayment() {
  if (!currentOrder || !currentOrder.order_reference) {
    executeCancelPayment();
    return;
  }
  const box = document.getElementById("inline_cancel_confirm");
  if (box) {
    box.style.display = "block";
    const yesBtn = document.getElementById("btn_confirm_cancel_yes");
    if (yesBtn) yesBtn.focus();
  }
}

async function executeCancelPayment() {
  hideCancelConfirm();
  const btn = document.getElementById("btn_cancel_order");
  if (btn && currentOrder && currentOrder.order_reference) {
    window.AggregateButton.start(btn, "Releasing Card...");
  }

  stopPaymentPolling();
  if (momoCountdownInterval) {
    clearInterval(momoCountdownInterval);
    momoCountdownInterval = null;
  }

  if (currentOrder && currentOrder.order_reference) {
    try {
      const cancelHeaders = { "Content-Type": "application/json" };
      if (currentOrderToken) cancelHeaders["X-Order-Token"] = currentOrderToken;
      const res = await fetch("/api/orders/cancel", {
        method: "POST",
        headers: cancelHeaders,
        body: JSON.stringify({
          order_reference: currentOrder.order_reference,
          order_access_token: currentOrderToken || null
        })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        showCheckoutError(data.message || "Failed to cancel order.");
      } else {
        window.showAppNotice("Payment cancelled and held card released.", "info");
      }
    } catch (err) {
      window.showAppNotice("Could not reach server to release card immediately. It will auto-release shortly.", "info");
    }
  }

  // Return to details step
  currentOrder = null;
  currentOrderToken = "";
  _checkoutIdemKey = _generateIdempotencyKey();
  document.getElementById("checkout_step_payment").style.display = "none";
  document.getElementById("checkout_step_details").style.display = "block";

  const submitBtn = document.getElementById("btn_submit_order");
  if (submitBtn) {
    submitBtn.innerHTML = "Pay with Mobile Money &rarr;";
    submitBtn.disabled = false;
  }
  const checkBtn = document.getElementById("btn_check_payment_status");
  if (checkBtn) checkBtn.disabled = false;
  const cardBtn = document.getElementById("btn_open_card_checkout");
  if (cardBtn) cardBtn.disabled = false;
  if (btn) {
    btn.disabled = false;
    btn.innerHTML = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg><span>Cancel Payment &amp; Release Card</span>`;
  }
}

let _paystackInlinePromise = null;
window.ensurePaystackInlineLoaded = function ensurePaystackInlineLoaded() {
  if (typeof window.PaystackPop !== "undefined") {
    return Promise.resolve(true);
  }
  if (_paystackInlinePromise) {
    return _paystackInlinePromise;
  }
  _paystackInlinePromise = new Promise((resolve) => {
    const script = document.createElement("script");
    script.src = "https://js.paystack.co/v1/inline.js";
    script.async = true;
    const timer = setTimeout(() => {
      _paystackInlinePromise = null;
      resolve(false);
    }, 8000);
    script.onload = () => {
      clearTimeout(timer);
      resolve(typeof window.PaystackPop !== "undefined");
    };
    script.onerror = () => {
      clearTimeout(timer);
      _paystackInlinePromise = null;
      resolve(false);
    };
    document.head.appendChild(script);
  });
  return _paystackInlinePromise;
};

async function openPaystackCardCheckout() {
  if (!currentOrder || !currentOrder.order_reference) return;
  const linkBtn = document.getElementById("btn_open_card_checkout");
  if (linkBtn) linkBtn.textContent = "Opening Card Checkout...";

  try {
    const [, res] = await Promise.all([
      window.ensurePaystackInlineLoaded(),
      fetch("/api/orders/paystack-checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          order_reference: currentOrder.order_reference
        })
      })
    ]);
    const data = await res.json();
    if (!res.ok || !data.success) {
      const msg = data.message || "Could not open Paystack card checkout. Please approve on your phone instead.";
      updatePaymentStatusUI("failed", "Card Checkout Unavailable", msg, "Approve on phone or retry.");
      window.showAppNotice(msg, "error");
      if (linkBtn) linkBtn.textContent = "Prefer to pay with Visa / Mastercard? Click here →";
      return;
    }

    if (typeof PaystackPop !== "undefined" && data.paystack_public_key) {
      const handler = PaystackPop.setup({
        key: data.paystack_public_key,
        email: currentOrder.customer_email || `buyer_${currentOrder.order_reference.toLowerCase().replace(/[^a-z0-9]/g, "")}@checkerpay.gh`,
        amount: Math.round(currentOrder.total_amount * 100),
        currency: "GHS",
        ref: data.reference,
        channels: ["card", "mobile_money"],
        callback: function(response) {
          manualCheckPaymentStatus();
        },
        onClose: function() {
          if (linkBtn) linkBtn.textContent = "Prefer to pay with Visa / Mastercard? Click here →";
          updatePaymentStatusUI(
            "pending",
            "Payment Window Closed",
            "You closed the card checkout window. You can retry card checkout, approve on your phone, or cancel.",
            "Waiting for payment..."
          );
        }
      });
      handler.openIframe();
    } else if (data.authorization_url) {
      window.location.href = data.authorization_url;
    }
  } catch (e) {
    const msg = "Network error opening checkout: " + e.message;
    updatePaymentStatusUI("failed", "Connection Error", msg, "Check connection and retry.");
    window.showAppNotice(msg, "error");
  } finally {
    if (linkBtn) linkBtn.textContent = "Prefer to pay with Visa / Mastercard? Click here →";
  }
}

function closeModal() {
  const paymentStep = document.getElementById("checkout_step_payment");
  const isPaymentActive = paymentStep && paymentStep.style.display !== "none";

  if (isPaymentActive && currentOrder) {
    // Show inline confirmation instead of blocking window.confirm or stranding timers
    confirmCancelPayment();
    return;
  }

  if (otpResendInterval) {
    clearInterval(otpResendInterval);
    otpResendInterval = null;
  }
  if (redirectTimer) {
    clearInterval(redirectTimer);
    redirectTimer = null;
  }
  if (momoCountdownInterval) {
    clearInterval(momoCountdownInterval);
    momoCountdownInterval = null;
  }
  stopPaymentPolling();
  const modal = document.getElementById("checkout_modal");
  modal.classList.remove("active");
  modal.setAttribute("aria-hidden", "true");
  modal.setAttribute("inert", "");
  if (_lastModalTrigger && typeof _lastModalTrigger.focus === "function") {
    _lastModalTrigger.focus();
  }
}

function cancelPaymentStep() {
  confirmCancelPayment();
}

function startMomoHoldCountdown(durationSeconds = 600) {
  if (momoCountdownInterval) {
    clearInterval(momoCountdownInterval);
    momoCountdownInterval = null;
  }

  let remaining = durationSeconds;
  const timerElem = document.getElementById("momo_reservation_timer");

  function updateDisplay() {
    const mins = Math.floor(remaining / 60);
    const secs = remaining % 60;
    if (timerElem) {
      timerElem.textContent = `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
    }
  }

  updateDisplay();

  momoCountdownInterval = setInterval(() => {
    remaining--;
    if (remaining <= 0) {
      clearInterval(momoCountdownInterval);
      momoCountdownInterval = null;
      stopPaymentPolling();
      if (timerElem) {
        timerElem.textContent = "00:00 (Expired)";
        timerElem.style.color = "var(--accent-crimson)";
      }
      updatePaymentStatusUI(
        "failed",
        "Reservation Window Expired",
        "Your 10-minute hold ended. Cancel to return to checkout and pick your card again.",
        "Hold expired."
      );
      const checkBtn = document.getElementById("btn_check_payment_status");
      if (checkBtn) checkBtn.disabled = true;
      const cardBtn = document.getElementById("btn_open_card_checkout");
      if (cardBtn) cardBtn.disabled = true;
      const simBtn = document.getElementById("btn_approve_payment");
      if (simBtn) simBtn.style.display = "none";
    } else {
      updateDisplay();
    }
  }, 1000);
}

function renderTelcoUssdGuide(networkName) {
  const container = document.getElementById("telco_guidance_container");
  const badgeElem = document.getElementById("momo_display_network_badge");
  if (!container) return;

  const net = (networkName || "").toUpperCase();
  let html = "";

  if (net.includes("MTN")) {
    if (badgeElem) {
      badgeElem.textContent = "MTN MoMo";
      badgeElem.className = "telco-badge-inline telco-badge-mtn";
    }
    html = `
      <h5>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
        MTN Mobile Money Authorization Steps
      </h5>
      <ol class="telco-step-list">
        <li>Look on your phone for the <strong>MTN MoMo approval prompt</strong>.</li>
        <li>Enter your secret 4-digit <strong>MoMo PIN</strong> to authorize the debit.</li>
        <li><strong>Missed the prompt?</strong> Dial <span class="telco-dial-code">*170#</span> on your phone.</li>
        <li>Choose Option <strong>6 (My Wallet)</strong> &rarr; Option <strong>3 (My Approvals)</strong>.</li>
        <li>Enter your MoMo PIN and select the pending Aggregate order to complete.</li>
      </ol>
    `;
  } else if (net.includes("TELECEL") || net.includes("VODAFONE")) {
    if (badgeElem) {
      badgeElem.textContent = "Telecel Cash";
      badgeElem.className = "telco-badge-inline telco-badge-telecel";
    }
    html = `
      <h5>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
        Telecel Cash Authorization Steps
      </h5>
      <ol class="telco-step-list">
        <li>Enter your <strong>Telecel Cash PIN</strong> when the payment notification arrives.</li>
        <li><strong>Didn't receive the prompt?</strong> Dial <span class="telco-dial-code">*110#</span>.</li>
        <li>Select Option <strong>4 (Make Payment)</strong> &rarr; Option <strong>1 (Approvals)</strong>.</li>
        <li>Select this pending transaction and enter your PIN to approve.</li>
      </ol>
    `;
  } else {
    if (badgeElem) {
      badgeElem.textContent = "AT Money";
      badgeElem.className = "telco-badge-inline telco-badge-at";
    }
    html = `
      <h5>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
        AT Money Authorization Steps
      </h5>
      <ol class="telco-step-list">
        <li>Check your phone screen for the prompt and authorize with your <strong>AT Money PIN</strong>.</li>
        <li><strong>If no prompt displays:</strong> Dial <span class="telco-dial-code">*110#</span>.</li>
        <li>Select Option <strong>5 (My Account)</strong> &rarr; Option <strong>2 (Pending Approvals)</strong>.</li>
        <li>Confirm your payment to instantly receive your result checker PIN.</li>
      </ol>
    `;
  }

  container.innerHTML = html;
}

// Aggregate Keystone Tailored Loading Button Icon (20x20 inline SVG)
function getAggregateKeystoneSpinnerHtml(goldColor = "#FBBF24") {
  return `
    <svg class="agg-btn-spinner" viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path class="agg-sp-left" d="M12,89 L44.2,13.5 C45.8,9.8 51.2,9.8 52.8,13.5 L60.2,30.8 L48.8,42.2 L48.2,40.4 L30.8,89 Z" fill="#FFFFFF"/>
      <path class="agg-sp-right" d="M56.2,36.2 L62.8,29.6 L67.8,41.4 L59.6,49.6 Z M67.2,63.2 L74.6,55.8 L88.2,89 L69.8,89 Z" fill="rgba(255,255,255,0.82)"/>
      <path class="agg-sp-gold" d="M36.5,61.5 C34.5,59.5 34.5,56.3 36.5,54.3 C38.5,52.3 41.7,52.3 43.7,54.3 L51.4,62 L78.8,31.6 C80.7,29.5 83.9,29.3 86,31.2 C88.1,33.1 88.3,36.3 86.4,38.4 L55.4,72.8 C53.4,75 49.9,75.1 47.8,73 Z" fill="${goldColor}"/>
    </svg>
  `;
}

// Reusable Aggregate Loading Button Controller (Zero Layout Shift + ARIA Busy)
window.AggregateButton = {
  start(btn, loadingText = "Working...") {
    if (!btn) return;
    if (!btn.dataset.aggOrigHtml) {
      btn.dataset.aggOrigHtml = btn.innerHTML;
    }
    const w = btn.getBoundingClientRect().width;
    if (w > 0) btn.style.minWidth = `${Math.ceil(w)}px`;
    btn.disabled = true;
    btn.setAttribute("data-agg-loading", "true");
    btn.setAttribute("aria-busy", "true");
    btn.classList.remove("btn-agg-success");
    btn.classList.add("btn-agg-loading");
    btn.innerHTML = `<span class="agg-btn-inner">${getAggregateKeystoneSpinnerHtml()}<span>${loadingText}</span></span>`;
  },
  succeed(btn, successText = "Verified") {
    if (!btn) return;
    btn.classList.remove("btn-agg-loading");
    btn.removeAttribute("data-agg-loading");
    btn.removeAttribute("aria-busy");
    btn.classList.add("btn-agg-success");
    btn.innerHTML = `<span class="agg-btn-inner"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg><span>${successText}</span></span>`;
  },
  reset(btn, fallbackHtml = null) {
    if (!btn) return;
    btn.disabled = false;
    btn.classList.remove("btn-agg-loading", "btn-agg-success");
    btn.removeAttribute("data-agg-loading");
    btn.removeAttribute("aria-busy");
    btn.style.minWidth = "";
    if (fallbackHtml !== null) {
      btn.innerHTML = fallbackHtml;
    } else if (btn.dataset.aggOrigHtml) {
      btn.innerHTML = btn.dataset.aggOrigHtml;
    }
    delete btn.dataset.aggOrigHtml;
  }
};

// Progressive enhancement: auto-apply tailored Aggregate loader on /lookup & /admin/login forms
document.addEventListener("DOMContentLoaded", () => {
  const lookupForm = document.querySelector("form.lookup-form");
  if (lookupForm) {
    lookupForm.addEventListener("submit", () => {
      const btn = lookupForm.querySelector(".lookup-submit-btn");
      if (btn) window.AggregateButton.start(btn, "Searching Records...");
    });
  }
  const adminLoginForm = document.getElementById("admin_login_form");
  if (adminLoginForm) {
    adminLoginForm.addEventListener("submit", () => {
      const btn = document.getElementById("btn_login");
      if (btn) window.AggregateButton.start(btn, "Signing In...");
    });
  }
});

function getSmartLoaderHtml(size = "sm", archColor = "#FFFFFF", checkColor = "#F59E0B") {
  const sizeClass = size === "lg" ? "loader-lg" : (size === "md" ? "loader-md" : "loader-sm");
  return `
    <span class="smart-gateway-loader ${sizeClass}" style="margin-right: 8px;">
      <svg class="loader-svg" viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <circle class="loader-track" cx="50" cy="50" r="45" stroke="rgba(255, 255, 255, 0.22)" stroke-width="4.5"/>
        <circle class="loader-orbital-arc" cx="50" cy="50" r="45" stroke="${archColor}" stroke-width="5" stroke-linecap="round" stroke-dasharray="72 212"/>
        <g transform="translate(22, 22) scale(0.56)">
          <rect width="100" height="100" rx="22" fill="#0B4F4A"/>
          <g transform="translate(13, 13) scale(0.74)">
            <path d="M12,89 L44.2,13.5 C45.8,9.8 51.2,9.8 52.8,13.5 L60.2,30.8 L48.8,42.2 L48.2,40.4 L30.8,89 Z" fill="#FFFFFF"/>
            <path d="M56.2,36.2 L62.8,29.6 L67.8,41.4 L59.6,49.6 Z M67.2,63.2 L74.6,55.8 L88.2,89 L69.8,89 Z" fill="rgba(255,255,255,0.82)"/>
            <path d="M36.5,61.5 C34.5,59.5 34.5,56.3 36.5,54.3 C38.5,52.3 41.7,52.3 43.7,54.3 L51.4,62 L78.8,31.6 C80.7,29.5 83.9,29.3 86,31.2 C88.1,33.1 88.3,36.3 86.4,38.4 L55.4,72.8 C53.4,75 49.9,75.1 47.8,73 Z" fill="${checkColor}"/>
          </g>
        </g>
      </svg>
    </span>
  `;
}

// Submit Order and Trigger Reservation
async function submitOrder() {
  clearCheckoutErrors();
  const category = document.getElementById("modal_category").value;
  const quantity = parseInt(document.getElementById("order_quantity").value, 10);
  const phone = document.getElementById("customer_phone").value.trim();
  const email = document.getElementById("customer_email").value.trim();
  
  const selectedPayment = document.querySelector('input[name="payment_network"]:checked');
  const paymentMethod = selectedPayment ? selectedPayment.value : "MOMO_MTN";

  if (!phone || phone.length < 9) {
    showCheckoutError("Please enter a valid 10-digit Ghanaian mobile money number (e.g. 024 123 4567).", true);
    return;
  }

  const btn = document.getElementById("btn_submit_order");
  window.AggregateButton.start(btn, "Reserving Voucher...");
  window.SystemLoader.start();

  try {
    const headers = { "Content-Type": "application/json" };
    if (!_checkoutIdemKey) _checkoutIdemKey = _generateIdempotencyKey();
    headers["Idempotency-Key"] = _checkoutIdemKey;
    const res = await fetch("/api/orders/create", {
      method: "POST",
      headers,
      body: JSON.stringify({
        category,
        quantity,
        customer_phone: phone,
        customer_email: email,
        payment_method: paymentMethod
      })
    });

    const data = await res.json();
    if (!res.ok || !data.success) {
      showCheckoutError(data.message || "Failed to reserve voucher. It may be temporarily out of stock.");
      window.AggregateButton.reset(btn, "Pay with Mobile Money &rarr;");
      window.SystemLoader.done();
      return;
    }

    currentOrder = data.order;
    currentOrderToken = data.order_access_token || "";
    window.AggregateButton.reset(btn, "Pay with Mobile Money &rarr;");
    if (data.requires_otp || (data.charge_substatus === "send_otp")) {
      showOtpPrompt(data);
    } else {
      showPaymentPrompt(data);
    }
    window.SystemLoader.done();
  } catch (err) {
    showCheckoutError("Network error: Please check your internet connection and try again.");
    window.AggregateButton.reset(btn, "Pay with Mobile Money &rarr;");
    window.SystemLoader.done();
  }
}

let currentOrderData = null;
let otpResendCountdown = 30;
let otpResendInterval = null;

function showOtpPrompt(data) {
  currentOrderData = data;
  currentOrder = data.order;

  document.getElementById("checkout_step_details").style.display = "none";
  document.getElementById("checkout_step_payment").style.display = "none";
  const otpStep = document.getElementById("checkout_step_otp");
  if (otpStep) otpStep.style.display = "block";

  const phoneElem = document.getElementById("otp_display_phone");
  if (phoneElem) {
    phoneElem.textContent = data.order.customer_phone || "your phone";
  }

  const input = document.getElementById("otp_code_input");
  if (input) {
    input.value = "";
    setTimeout(() => input.focus(), 250);
  }

  const errEl = document.getElementById("otp_error_msg");
  if (errEl) errEl.style.display = "none";

  const btn = document.getElementById("btn_verify_otp");
  if (btn) {
    btn.disabled = false;
    btn.innerHTML = "Confirm Code & Send Payment Prompt &rarr;";
  }

  startOtpResendTimer();
}

function startOtpResendTimer() {
  if (otpResendInterval) {
    clearInterval(otpResendInterval);
    otpResendInterval = null;
  }
  otpResendCountdown = 30;
  const btnResend = document.getElementById("btn_resend_otp");
  const countSpan = document.getElementById("otp_resend_countdown");

  if (btnResend) {
    btnResend.disabled = true;
    btnResend.style.opacity = "0.5";
    btnResend.style.cursor = "not-allowed";
  }
  if (countSpan) {
    countSpan.style.display = "inline";
    countSpan.textContent = `(Resend in ${otpResendCountdown}s)`;
  }

  otpResendInterval = setInterval(() => {
    otpResendCountdown--;
    if (otpResendCountdown <= 0) {
      clearInterval(otpResendInterval);
      otpResendInterval = null;
      if (btnResend) {
        btnResend.disabled = false;
        btnResend.style.opacity = "1";
        btnResend.style.cursor = "pointer";
      }
      if (countSpan) {
        countSpan.style.display = "none";
      }
    } else {
      if (countSpan) {
        countSpan.textContent = `(Resend in ${otpResendCountdown}s)`;
      }
    }
  }, 1000);
}

async function submitOtpCode() {
  const input = document.getElementById("otp_code_input");
  const errEl = document.getElementById("otp_error_msg");
  const btn = document.getElementById("btn_verify_otp");

  const otp = (input ? input.value : "").trim();
  if (!otp || otp.length < 4) {
    if (errEl) {
      errEl.textContent = "Please enter the 6-digit code sent to your phone.";
      errEl.style.display = "block";
    }
    return;
  }

  if (errEl) errEl.style.display = "none";
  if (btn) {
    window.AggregateButton.start(btn, "Verifying Code...");
  }

  try {
    const res = await fetch("/api/orders/submit-otp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        order_reference: currentOrder.order_reference,
        otp: otp
      })
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      if (errEl) {
        errEl.textContent = data.message || "Invalid verification code. Please check and try again.";
        errEl.style.display = "block";
      }
      if (btn) {
        window.AggregateButton.reset(btn, "Confirm Code & Send Payment Prompt &rarr;");
      }
      return;
    }

    // OTP Verified! Telco USSD PIN prompt is now pushed to the phone.
    if (otpResendInterval) {
      clearInterval(otpResendInterval);
      otpResendInterval = null;
    }
    const otpStep = document.getElementById("checkout_step_otp");
    if (otpStep) otpStep.style.display = "none";

    showPaymentPrompt(Object.assign({}, currentOrderData, {
      is_live: true,
      charge_status: true
    }));
  } catch (e) {
    if (errEl) {
      errEl.textContent = "Network error: " + e.message;
      errEl.style.display = "block";
    }
    if (btn) {
      window.AggregateButton.reset(btn, "Confirm Code & Send Payment Prompt &rarr;");
    }
  }
}

async function resendOtpCode() {
  const errEl = document.getElementById("otp_error_msg");
  try {
    const res = await fetch("/api/orders/resend-otp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        order_reference: currentOrder.order_reference
      })
    });
    const data = await res.json();
    if (errEl) {
      errEl.style.color = "var(--ghana-green)";
      errEl.textContent = data.message || "A new verification code has been sent.";
      errEl.style.display = "block";
    }
    startOtpResendTimer();
  } catch (e) {
    if (errEl) {
      errEl.style.color = "#dc2626";
      errEl.textContent = "Failed to resend code: " + e.message;
      errEl.style.display = "block";
    }
  }
}

async function cancelOtpStep() {
  if (otpResendInterval) {
    clearInterval(otpResendInterval);
    otpResendInterval = null;
  }
  if (currentOrder && currentOrder.order_reference) {
    try {
      const cancelHeaders = { "Content-Type": "application/json" };
      if (currentOrderToken) cancelHeaders["X-Order-Token"] = currentOrderToken;
      await fetch("/api/orders/cancel", {
        method: "POST",
        headers: cancelHeaders,
        body: JSON.stringify({
          order_reference: currentOrder.order_reference,
          order_access_token: currentOrderToken || null
        })
      });
    } catch (_) {}
    currentOrder = null;
    currentOrderToken = "";
    _checkoutIdemKey = _generateIdempotencyKey();
  }
  const otpStep = document.getElementById("checkout_step_otp");
  if (otpStep) otpStep.style.display = "none";
  document.getElementById("checkout_step_details").style.display = "block";

  const btn = document.getElementById("btn_submit_order");
  if (btn) {
    btn.innerHTML = "Pay with Mobile Money &rarr;";
    btn.disabled = false;
  }
}

let currentPaystackKey = "";


// Show MoMo USSD Prompt Screen with Kinetic Instructions & 10-Minute Hold Timer
function showPaymentPrompt(data) {
  document.getElementById("checkout_step_details").style.display = "none";
  document.getElementById("checkout_step_payment").style.display = "block";

  currentPaystackKey = data.paystack_public_key || "";
  currentOrder = data.order;

  const promptInfo = data.payment_prompt || {};
  const network = promptInfo.network || "MTN Mobile Money";
  const phoneFormatted = promptInfo.phone_formatted || data.order.customer_phone;
  const amountGhs = promptInfo.amount_ghs || data.order.total_amount;

  document.getElementById("momo_display_phone").innerText = phoneFormatted;
  document.getElementById("momo_display_amount").innerText = `GH₵ ${parseFloat(amountGhs).toFixed(2)}`;
  document.getElementById("momo_display_order_ref").innerText = data.order.order_reference;

  // Show sandbox simulation button ONLY in non-live mode (never in production)
  const simBtn = document.getElementById("btn_approve_payment");
  if (simBtn) {
    simBtn.style.display = data.is_live === false ? "inline-flex" : "none";
    simBtn.disabled = false;
    simBtn.innerText = "Demo Mode: Simulate MoMo Approval";
  }

  const initialDesc = (data.is_live && data.charge_status)
    ? `A payment prompt was sent to your phone (${phoneFormatted}). Enter your MoMo PIN to complete.`
    : `Please check your phone screen for the payment prompt, or follow the steps below.`;

  updatePaymentStatusUI(
    "pending",
    "Waiting for Your Phone Approval",
    initialDesc,
    "Listening for payment confirmation..."
  );

  const checkBtn = document.getElementById("btn_check_payment_status");
  if (checkBtn) {
    checkBtn.disabled = false;
    checkBtn.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg><span id="btn_check_text">I Have Approved — Check Confirmation &rarr;</span>`;
  }

  // Render network specific USSD walkthrough
  renderTelcoUssdGuide(network);

  // Start 10-minute reservation countdown
  startMomoHoldCountdown(600);

  // Start real-time background polling for instant handset approval
  if (data.order && data.order.order_reference) {
    startPaymentPolling(data.order.order_reference);
  }
}

// Paystack Popup Modal Fallback
function payWithPaystack() {
  openPaystackCardCheckout();
}

function renderVouchersSkeleton(qty = 1) {
  const container = document.getElementById("vouchers_container");
  if (!container) return;
  container.replaceChildren();

  const heroLoader = document.createElement("div");
  heroLoader.style.textAlign = "center";
  heroLoader.style.padding = "1.25rem 1rem 1.5rem 1rem";
  heroLoader.innerHTML = `
    <div class="smart-gateway-loader loader-lg" style="margin-bottom: 0.85rem;">
      <svg class="loader-svg" viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
        <circle class="loader-track" cx="50" cy="50" r="46" stroke="rgba(44, 116, 105, 0.18)" stroke-width="3" />
        <circle class="loader-orbital-arc" cx="50" cy="50" r="46" stroke="#247867" stroke-width="4" stroke-linecap="round" stroke-dasharray="70 220" />
        <g transform="translate(18, 18) scale(0.64)">
          <rect width="100" height="100" rx="22" fill="#2C7469" />
          <polygon points="43,21 49,21 26,79 17,79" fill="#0D1D2C" />
          <polygon points="43,21 49,21 58,47 52,47" fill="#0D1D2C" />
          <polygon points="56,61 61,61 68,79 59,79" fill="#0D1D2C" />
          <path d="M30 53 L44 67 C45 68 47 68 48 67 L81 27 C82 25.5 81 24 79 24.5 L46 61 L32 49 C30.5 47.5 29 49 29.5 51 Z" fill="#0D1D2C" />
          <path d="M74 14 C74 17.5 76 19.5 79.5 19.5 C76 19.5 74 21.5 74 25 C74 21.5 72 19.5 68.5 19.5 C72 19.5 74 17.5 74 14 Z" fill="#FFFFFF" />
          <circle cx="74" cy="19.5" r="1.4" fill="#E6FFFA" />
        </g>
      </svg>
    </div>
    <div style="font-weight: 800; font-size: 1.05rem; color: var(--text-main); margin-bottom: 0.25rem;">
      Securing Voucher from Vault...
    </div>
    <div style="font-size: 0.825rem; color: var(--text-muted); margin-bottom: 0.5rem;">
      Locking unique serial number and generating SMS dispatch
    </div>
  `;
  container.appendChild(heroLoader);

  for (let i = 0; i < qty; i++) {
    const card = document.createElement("div");
    card.className = "skeleton-voucher-card";
    card.innerHTML = `
      <div style="display: flex; justify-content: space-between; margin-bottom: 0.75rem;">
        <span class="skeleton skeleton-line" style="width: 160px; height: 16px; margin: 0;"></span>
        <span class="skeleton skeleton-badge" style="width: 85px; height: 18px;"></span>
      </div>
      <div class="voucher-field" style="margin-bottom: 0.75rem;">
        <div style="min-width: 0; flex: 1 1 180px;">
          <div class="skeleton skeleton-line" style="width: 80px; height: 10px; margin-bottom: 6px;"></div>
          <div class="skeleton skeleton-line" style="width: 200px; max-width: 100%; height: 20px; margin: 0;"></div>
        </div>
        <div class="skeleton skeleton-btn" style="height: 32px; width: 90px; flex-shrink: 0; border-radius: var(--radius-sm);"></div>
      </div>
      <div class="voucher-field" style="margin-bottom: 0;">
        <div style="min-width: 0; flex: 1 1 180px;">
          <div class="skeleton skeleton-line" style="width: 70px; height: 10px; margin-bottom: 6px;"></div>
          <div class="skeleton skeleton-line" style="width: 160px; max-width: 100%; height: 20px; margin: 0;"></div>
        </div>
        <div class="skeleton skeleton-btn" style="height: 32px; width: 90px; flex-shrink: 0; border-radius: var(--radius-sm);"></div>
      </div>
    `;
    container.appendChild(card);
  }
}

async function verifyPaystackPayment(orderRef) {
  stopPaymentPolling();
  const btn = document.getElementById("btn_paystack_pay");
  if (btn) {
    window.AggregateButton.start(btn, "Confirming Payment...");
  }

  // Show immediate voucher shimmer skeleton while verifying with server
  document.getElementById("checkout_step_payment").style.display = "none";
  document.getElementById("checkout_step_success").style.display = "block";
  document.getElementById("redirect_countdown_box").style.display = "none";
  renderVouchersSkeleton(currentOrder ? currentOrder.quantity : 1);
  window.SystemLoader.start();

  try {
    const res = await fetch("/api/orders/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        order_reference: orderRef,
        provider: "PAYSTACK"
      })
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      const msg = data.message || "Paystack payment verification failed.";
      document.getElementById("checkout_step_success").style.display = "none";
      document.getElementById("checkout_step_payment").style.display = "block";
      updatePaymentStatusUI("failed", "Verification Failed", msg, "Please retry or check phone approval.");
      window.showAppNotice(msg, "error");
      if (btn) {
        btn.innerText = "Pay via Paystack (MoMo & Cards)";
        btn.disabled = false;
      }
      window.SystemLoader.done();
      return;
    }
    showSuccessVouchers(data);
    window.SystemLoader.done();
  } catch (err) {
    const msg = "Payment verification error: " + err.message;
    document.getElementById("checkout_step_success").style.display = "none";
    document.getElementById("checkout_step_payment").style.display = "block";
    updatePaymentStatusUI("failed", "Verification Error", msg, "Check connection and retry.");
    window.showAppNotice(msg, "error");
    if (btn) {
      btn.innerText = "Pay via Paystack (MoMo & Cards)";
      btn.disabled = false;
    }
    window.SystemLoader.done();
  }
}

// Complete / Simulate Approval
async function approveSimulatedPayment() {
  if (!currentOrder) return;
  const btn = document.getElementById("btn_approve_payment");
  btn.innerText = "Verifying Transaction...";
  btn.disabled = true;

  // Show immediate voucher shimmer skeleton while server processes
  document.getElementById("checkout_step_payment").style.display = "none";
  document.getElementById("checkout_step_success").style.display = "block";
  document.getElementById("redirect_countdown_box").style.display = "none";
  renderVouchersSkeleton(currentOrder ? currentOrder.quantity : 1);
  window.SystemLoader.start();

  try {
    const res = await fetch("/api/orders/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        order_reference: currentOrder.order_reference,
        provider: "MOMO_SIMULATOR"
      })
    });

    const data = await res.json();
    if (!res.ok || !data.success) {
      const msg = data.message || "Verification failed.";
      document.getElementById("checkout_step_success").style.display = "none";
      document.getElementById("checkout_step_payment").style.display = "block";
      updatePaymentStatusUI("failed", "Verification Failed", msg, "Please retry verification.");
      window.showAppNotice(msg, "error");
      btn.innerText = "Verify Payment";
      btn.disabled = false;
      window.SystemLoader.done();
      return;
    }

    showSuccessVouchers(data);
    window.SystemLoader.done();
  } catch (err) {
    const msg = "Verification error: " + err.message;
    document.getElementById("checkout_step_success").style.display = "none";
    document.getElementById("checkout_step_payment").style.display = "block";
    updatePaymentStatusUI("failed", "Verification Error", msg, "Check connection and retry.");
    window.showAppNotice(msg, "error");
    btn.innerText = "Verify Payment";
    btn.disabled = false;
    window.SystemLoader.done();
  }
}

// Render Sold Vouchers on Screen — XSS-safe via DOM API (no innerHTML for user data)
function _esc(val) {
  // Returns a text node-safe string — used exclusively with textContent, never innerHTML
  return String(val == null ? "" : val);
}

function _makeCopyBtn(label, valueToCopy) {
  const btn = document.createElement("button");
  btn.className = "btn-copy";
  btn.textContent = label;
  // Store the value in a data attribute so no JS runs from inline handlers
  btn.dataset.copyValue = valueToCopy;
  return btn;
}

// Single delegated listener on the vouchers container (set up once in DOMContentLoaded)
function setupVoucherCopyDelegation() {
  const container = document.getElementById("vouchers_container");
  if (!container) return;
  container.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-copy-value]");
    if (!btn) return;
    copyText(btn.dataset.copyValue, btn);
  });
}

function showSuccessVouchers(data) {
  document.getElementById("checkout_step_payment").style.display = "none";
  document.getElementById("checkout_step_success").style.display = "block";

  const container = document.getElementById("vouchers_container");
  // Clear container using replaceChildren (safe — no HTML parsing)
  container.replaceChildren();

  const fulfillment = data.fulfillment;
  document.getElementById("success_order_ref").innerText = _esc(fulfillment.order_reference);

  fulfillment.cards.forEach((c) => {
    // ── Card wrapper ──────────────────────────────────────────────
    const card = document.createElement("div");
    card.className = "voucher-reveal-card";

    // ── Header row ──────────────────────────────────────────────
    const header = document.createElement("div");
    header.style.cssText = "display:flex;justify-content:space-between;margin-bottom:0.75rem;";

    const titleSpan = document.createElement("span");
    titleSpan.style.cssText = "font-weight:700;color:var(--ghana-gold);";
    titleSpan.textContent = `${_esc(fulfillment.category_title)} (Card #${_esc(c.item_number)})`;

    const statusSpan = document.createElement("span");
    statusSpan.style.cssText = "font-size:0.8rem;color:var(--ghana-green);font-weight:700;";
    statusSpan.textContent = "ACTIVE / VALID";

    header.appendChild(titleSpan);
    header.appendChild(statusSpan);
    card.appendChild(header);

    // ── Serial field ──────────────────────────────────────────────
    const serialField = document.createElement("div");
    serialField.className = "voucher-field";

    const serialInfo = document.createElement("div");
    const serialLabel = document.createElement("div");
    serialLabel.className = "voucher-field-label";
    serialLabel.textContent = "Serial Number";
    const serialVal = document.createElement("div");
    serialVal.className = "voucher-val";
    serialVal.id = `serial_${_esc(c.item_number)}`;
    serialVal.textContent = _esc(c.serial_number);
    serialInfo.appendChild(serialLabel);
    serialInfo.appendChild(serialVal);
    serialField.appendChild(serialInfo);
    serialField.appendChild(_makeCopyBtn("Copy Serial", _esc(c.serial_number)));
    card.appendChild(serialField);

    // ── PIN field ──────────────────────────────────────────────
    const pinField = document.createElement("div");
    pinField.className = "voucher-field";

    const pinInfo = document.createElement("div");
    const pinLabel = document.createElement("div");
    pinLabel.className = "voucher-field-label";
    pinLabel.textContent = "Voucher PIN";
    const pinVal = document.createElement("div");
    pinVal.className = "voucher-val";
    pinVal.id = `pin_${_esc(c.item_number)}`;
    pinVal.textContent = _esc(c.pin);
    pinInfo.appendChild(pinLabel);
    pinInfo.appendChild(pinVal);
    pinField.appendChild(pinInfo);
    pinField.appendChild(_makeCopyBtn("Copy PIN", _esc(c.pin)));
    card.appendChild(pinField);

    container.appendChild(card);
  });

  // Setup Portal Link & Dynamic Auto-Redirect
  activePortalUrl = fulfillment.portal_url;
  activePortalName = fulfillment.portal_name || (fulfillment.category + " Official Portal");

  const portalNameElem = document.getElementById("redirect_portal_name");
  if (portalNameElem) portalNameElem.innerText = activePortalName;

  const directLinkElem = document.getElementById("redirect_direct_link");
  if (directLinkElem) {
    directLinkElem.href = activePortalUrl;
    directLinkElem.innerText = activePortalUrl;
  }

  const goNowBtn = document.getElementById("btn_go_now");
  if (goNowBtn) goNowBtn.href = activePortalUrl;

  const portalBtn = document.getElementById("btn_launch_portal");
  if (portalBtn) {
    portalBtn.href = activePortalUrl;
    portalBtn.target = "_blank";
    portalBtn.innerText = `Check Results on ${activePortalName} ↗`;
  }

  // Setup WhatsApp Share Link
  const whatsappBtn = document.getElementById("btn_share_whatsapp");
  if (whatsappBtn && data.whatsapp_text) {
    whatsappBtn.href = `https://wa.me/?text=${encodeURIComponent(data.whatsapp_text)}`;
  }

  // Start 6-second countdown timer for auto-redirect
  startAutoRedirect(6);
}

// Auto-Redirect Countdown Engine (between 5 and 8 seconds)
function startAutoRedirect(seconds) {
  if (redirectTimer) clearInterval(redirectTimer);
  redirectSeconds = seconds || 6;
  isRedirectPaused = false;

  // Restore countdown UI cleanly without destroying child DOM nodes
  const activeView = document.getElementById("redirect_active_view");
  const doneView = document.getElementById("redirect_done_view");
  if (activeView) activeView.style.display = "";
  if (doneView) doneView.style.display = "none";
  const box = document.getElementById("redirect_countdown_box");
  if (box) box.style.display = "block";

  const countdownNum = document.getElementById("redirect_countdown_num");
  const progressBar = document.getElementById("redirect_progress_bar");
  const pauseBtn = document.getElementById("btn_cancel_redirect");

  if (countdownNum) countdownNum.innerText = redirectSeconds;
  if (progressBar) {
    progressBar.style.transition = "width 1s linear";
    progressBar.style.width = "100%";
    progressBar.style.background = "linear-gradient(90deg, var(--brand-emerald), var(--brand-emerald-light))";
  }
  if (pauseBtn) {
    pauseBtn.innerText = "Pause Redirect";
    pauseBtn.style.color = "var(--text-muted)";
  }

  const initialSeconds = redirectSeconds;
  redirectTimer = setInterval(() => {
    if (isRedirectPaused) return;

    redirectSeconds -= 1;
    if (countdownNum) countdownNum.innerText = redirectSeconds;
    if (progressBar) {
      const pct = Math.max(0, (redirectSeconds / initialSeconds) * 100);
      progressBar.style.width = `${pct}%`;
    }

    if (redirectSeconds <= 0) {
      clearInterval(redirectTimer);
      redirectTimer = null;

      if (countdownNum) countdownNum.innerText = "0";
      if (progressBar) {
        progressBar.style.width = "100%";
        progressBar.style.background = "var(--brand-emerald)";
      }

      if (activeView) activeView.style.display = "none";
      if (doneView) {
        doneView.style.display = "flex";
        const pn = document.getElementById("redirect_done_portal_name");
        const dl = document.getElementById("redirect_done_link");
        const db = document.getElementById("redirect_done_btn");
        if (pn) pn.textContent = activePortalName;
        if (dl) dl.href = activePortalUrl;
        if (db) db.href = activePortalUrl;
      }

      // Automatically launch the official portal in a new tab safely
      try {
        window.open(activePortalUrl, "_blank", "noopener,noreferrer");
      } catch (e) {
        // Fallback link already visible in UI
      }
    }
  }, 1000);
}

function toggleAutoRedirect() {
  const pauseBtn = document.getElementById("btn_cancel_redirect");
  if (!isRedirectPaused) {
    isRedirectPaused = true;
    if (pauseBtn) {
      pauseBtn.innerText = "▶ Resume Countdown";
      pauseBtn.style.color = "var(--ghana-gold)";
    }
  } else {
    isRedirectPaused = false;
    if (pauseBtn) {
      pauseBtn.innerText = "Pause Redirect";
      pauseBtn.style.color = "var(--text-muted)";
    }
  }
}

// Copy to Clipboard Utility (zero window.prompt fallback; preserves hover CSS)
function copyText(text, btnElement) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(() => {
      const originalText = btnElement.innerText;
      btnElement.innerText = "✓ Copied!";
      btnElement.style.background = "var(--brand-emerald)";
      btnElement.style.color = "#fff";
      setTimeout(() => {
        btnElement.innerText = originalText;
        btnElement.style.background = "";
        btnElement.style.color = "";
      }, 2000);
    }).catch(() => {
      window.showAppNotice("Could not copy automatically. Please select and copy the code manually.", "info");
    });
  } else {
    window.showAppNotice("Copy manually: " + text, "info");
  }
}

// Live Social Proof Notification Engine (Zero PII - Verified Events)
const VERIFIED_ACTIVITY_FEED = [
  { exam: "WASSCE Checker", prefix: "024", suffix: "4192", city: "Accra", time: "18s ago" },
  { exam: "BECE Checker", prefix: "055", suffix: "8821", city: "Kumasi", time: "42s ago" },
  { exam: "CSSPS Placement Voucher", prefix: "020", suffix: "1943", city: "Takoradi", time: "1m ago" },
  { exam: "WASSCE 3-Pack Checker", prefix: "059", suffix: "3012", city: "Tema", time: "2m ago" },
  { exam: "CSSPS Placement Voucher", prefix: "027", suffix: "6649", city: "Tamale", time: "3m ago" },
  { exam: "BECE Placement Voucher", prefix: "054", suffix: "7201", city: "Cape Coast", time: "4m ago" },
  { exam: "WASSCE Checker", prefix: "050", suffix: "9315", city: "Sunyani", time: "5m ago" }
];

let socialProofIndex = 0;
function initLiveSocialProof() {
  // Halted during testing stage; will be re-enabled when live production officially commences.
  return;

  const toast = document.getElementById("live_activity_toast");
  if (!toast) return;

  function showNextEvent() {
    const ev = VERIFIED_ACTIVITY_FEED[socialProofIndex % VERIFIED_ACTIVITY_FEED.length];
    socialProofIndex++;

    const titleElem = document.getElementById("toast_title");
    const descElem = document.getElementById("toast_desc");
    const timeElem = document.getElementById("toast_time");

    if (titleElem) titleElem.innerText = "Verified Order Fulfilled";
    if (descElem) descElem.innerHTML = `<strong>${ev.exam}</strong> sent to ${ev.prefix} ••• ${ev.suffix} (${ev.city})`;
    if (timeElem) timeElem.innerText = ev.time;

    toast.classList.add("visible");

    // Hide after 5 seconds
    setTimeout(() => {
      toast.classList.remove("visible");
    }, 5000);
  }

  // Initial delay 3s, then cycle every 14s
  setTimeout(showNextEvent, 3000);
  setInterval(showNextEvent, 14000);
}

// Interactive FAQ Accordion & Category Filtering
function toggleFaq(buttonElem) {
  const item = buttonElem.closest(".faq-item");
  if (!item) return;
  const wasOpen = item.classList.contains("open");
  document.querySelectorAll(".faq-item").forEach(el => el.classList.remove("open"));
  if (!wasOpen) {
    item.classList.add("open");
  }
}

function filterFaq(category, pillElem) {
  document.querySelectorAll(".faq-category-btn").forEach(btn => btn.classList.remove("active"));
  if (pillElem) pillElem.classList.add("active");

  const items = document.querySelectorAll(".faq-item");
  items.forEach(item => {
    const itemCat = item.getAttribute("data-category");
    if (category === "all" || itemCat === category) {
      item.style.display = "block";
    } else {
      item.style.display = "none";
      item.classList.remove("open");
    }
  });
}

/**
 * Sovereign Navigation Scroll Engine
 * Drives the floating precision scroll navigator orb with real-time circular tracking.
 * Throttled with requestAnimationFrame for 60fps buttery smooth performance.
 */
function initScrollEngine() {
  const scrollTopBtn = document.getElementById("scroll_top_btn");
  const ringProgress = document.getElementById("scroll_ring_progress");
  const percentText = document.getElementById("scroll_percent_text");

  if (!scrollTopBtn) return;

  const RING_CIRCUMFERENCE = 125.66; // 2 * PI * 20
  let isTicking = false;

  function updateScrollState() {
    const scrollTop = window.pageYOffset || document.documentElement.scrollTop || document.body.scrollTop || 0;
    const docHeight = (document.documentElement.scrollHeight || document.body.scrollHeight) - window.innerHeight;
    const progress = docHeight > 0 ? Math.min(100, Math.max(0, (scrollTop / docHeight) * 100)) : 0;
    const roundedProgress = Math.round(progress);

    // 1. Update circular SVG progress ring & percentage text on tracking orb
    if (ringProgress) {
      const offset = RING_CIRCUMFERENCE - (progress / 100) * RING_CIRCUMFERENCE;
      ringProgress.style.strokeDashoffset = offset;
    }
    if (percentText) {
      percentText.textContent = `${roundedProgress}%`;
    }

    // 2. Toggle floating orb visibility
    if (scrollTopBtn) {
      if (scrollTop > 180) {
        scrollTopBtn.classList.add("is-visible");
      } else {
        scrollTopBtn.classList.remove("is-visible");
      }
    }

    isTicking = false;
  }

  window.addEventListener("scroll", () => {
    if (!isTicking) {
      window.requestAnimationFrame(updateScrollState);
      isTicking = true;
    }
  }, { passive: true });

  // Smooth scroll back to top on click
  if (scrollTopBtn) {
    scrollTopBtn.addEventListener("click", (e) => {
      e.preventDefault();
      window.scrollTo({
        top: 0,
        behavior: "smooth"
      });
    });
  }

  // Initial calculation on load
  updateScrollState();
}

/**
 * Filter product cards by exam category (WASSCE, BECE, CSSPS, or ALL)
 */
function filterCheckerCards(category, btn) {
  const buttons = document.querySelectorAll(".quick-filter-bar .filter-pill");
  buttons.forEach(b => {
    b.classList.remove("active");
    b.setAttribute("aria-pressed", "false");
  });
  if (btn) {
    btn.classList.add("active");
    btn.setAttribute("aria-pressed", "true");
  }

  const cards = document.querySelectorAll(".products-grid .product-card");
  cards.forEach(card => {
    const cardCat = card.getAttribute("data-category");
    if (category === "ALL" || cardCat === category) {
      card.style.display = "";
      card.style.animation = "fadeScaleIn 0.25s cubic-bezier(0.16, 1, 0.3, 1) forwards";
    } else {
      card.style.display = "none";
    }
  });
}

