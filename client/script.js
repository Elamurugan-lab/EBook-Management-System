/* ============================================================
   E-BOOK STORE — CENTRAL CLIENT JAVASCRIPT UTILITIES
============================================================ */

const API_BASE = ""; // Same-origin relative pathing

const TOKEN_KEY = "ebook_jwt_token";
const USER_KEY = "ebook_user_data";

// HTML Escaper (XSS Prevention)
function escapeHtml(str) {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

// Toast Notification Manager
function showToast(message, type = "info") {
  let container = document.getElementById("toast-container");
  if (!container) {
    container = document.createElement("div");
    container.id = "toast-container";
    container.setAttribute("aria-live", "polite");
    document.body.appendChild(container);
  }

  const toast = document.createElement("div");
  toast.className = `toast-msg ${type}`;
  toast.setAttribute("role", "status");

  let icon = "fa-info-circle";
  if (type === "success") icon = "fa-check-circle";
  if (type === "error") icon = "fa-exclamation-circle";

  toast.innerHTML = `<i class="fas ${icon}" aria-hidden="true"></i> <span>${escapeHtml(message)}</span>`;
  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = "0";
    setTimeout(() => toast.remove(), 300);
  }, 4000);
}

// Formatting Helpers
function formatPrice(value) {
  const num = parseFloat(value);
  return `$${(isNaN(num) ? 0 : num).toFixed(2)}`;
}

function formatDate(value) {
  if (!value) return "Recent";
  const d = new Date(value);
  return isNaN(d.getTime()) ? "Recent" : d.toLocaleDateString();
}

// Session Helpers
function getToken() {
  return localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY);
}

function getUser() {
  const data = localStorage.getItem(USER_KEY) || sessionStorage.getItem(USER_KEY);
  try {
    return data ? JSON.parse(data) : null;
  } catch (e) {
    return null;
  }
}

function isAdminUser(user = getUser()) {
  return Boolean(user && user.role === "admin");
}

function setSession(token, user, remember = true) {
  const storage = remember ? localStorage : sessionStorage;
  storage.setItem(TOKEN_KEY, token);
  storage.setItem(USER_KEY, JSON.stringify(user));
}

function clearSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
  sessionStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(USER_KEY);
}

function logout() {
  clearSession();
  showToast("Logged out successfully", "info");
  setTimeout(() => {
    window.location.href = "login.html";
  }, 450);
}

// API Fetch Helper
async function apiFetch(endpoint, options = {}) {
  const token = getToken();
  const headers = {
    "Content-Type": "application/json",
    ...options.headers
  };

  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const config = {
    ...options,
    headers
  };

  try {
    const res = await fetch(`${API_BASE}${endpoint}`, config);

    if (res.status === 401 && getToken()) {
      clearSession();
      showToast("Session expired. Please log in again.", "error");
      setTimeout(() => {
        window.location.href = "login.html";
      }, 1200);
    }

    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      throw new Error(data.message || `Server error (${res.status})`);
    }

    return data;
  } catch (err) {
    console.error("API Fetch Error:", err.message);
    throw err;
  }
}

// Dynamic Role-Aware Header Navigation
function initAuthHeader() {
  const user = getUser();
  const authNav = document.getElementById("authNavLinks");
  if (!authNav) return;

  if (user) {
    const isAdmin = isAdminUser(user);
    const primaryDashLink = isAdmin
      ? `<li class="nav-item"><a class="nav-link fw-semibold text-primary" href="admin.html"><i class="fas fa-user-shield me-1"></i> Admin Panel</a></li>`
      : `<li class="nav-item"><a class="nav-link" href="dashboard.html"><i class="fas fa-compass me-1"></i> User Dashboard</a></li>`;

    authNav.innerHTML = `
      ${primaryDashLink}
      <li class="nav-item">
        <a class="nav-link" href="profile.html">
          <i class="fas fa-user-circle me-1"></i> ${escapeHtml(user.name)}
          ${isAdmin ? '<span class="badge bg-warning text-dark ms-1">Admin</span>' : ''}
        </a>
      </li>
      <li class="nav-item d-flex align-items-center">
        <button type="button" class="btn btn-outline-danger btn-sm ms-lg-2" onclick="logout()">
          <i class="fas fa-sign-out-alt me-1"></i> Logout
        </button>
      </li>
    `;
  } else {
    authNav.innerHTML = `
      <li class="nav-item"><a class="nav-link" href="login.html">Sign In</a></li>
      <li class="nav-item"><a class="nav-link btn-nav-accent ms-lg-2" href="register.html">Create Account</a></li>
    `;
  }
}

// Page Auth Guard Check
function checkAuthGuard(requiredRole = null) {
  const user = getUser();
  const token = getToken();

  if (!token || !user) {
    showToast("Please log in to access this page.", "error");
    window.location.href = `login.html?redirect=${encodeURIComponent(window.location.pathname + window.location.search)}`;
    return false;
  }

  if (requiredRole && user.role !== requiredRole) {
    showToast("Access Denied: Admin access required.", "error");
    window.location.href = "dashboard.html";
    return false;
  }

  return true;
}

// Render genuine rating ONLY if rating data exists in DB
function renderBookRatingHTML(book) {
  if (book.rating === undefined || book.rating === null || isNaN(Number(book.rating)) || Number(book.rating) <= 0) {
    return "";
  }
  const ratingVal = Number(book.rating).toFixed(1);
  return `
    <div class="book-rating" aria-label="Rated ${ratingVal} out of 5">
      <i class="fas fa-star" aria-hidden="true"></i>
      <span>${escapeHtml(ratingVal)}</span>
    </div>
  `;
}

// Shared Loading & Empty State Helpers
function renderLoadingState(message = "Loading...") {
  return `
    <div class="col-12 text-center py-5">
      <div class="spinner-border text-primary" role="status">
        <span class="visually-hidden">${escapeHtml(message)}</span>
      </div>
      <p class="mt-2 text-muted small mb-0">${escapeHtml(message)}</p>
    </div>
  `;
}

function renderEmptyState(title, subtitle, icon = "fa-book-open", actionHtml = "") {
  return `
    <div class="col-12 text-center py-5">
      <div class="stat-icon blue mx-auto mb-3"><i class="fas ${escapeHtml(icon)}" aria-hidden="true"></i></div>
      <h5 class="fw-bold mb-1">${escapeHtml(title)}</h5>
      <p class="text-muted mb-3">${escapeHtml(subtitle)}</p>
      ${actionHtml}
    </div>
  `;
}

// Book Card Component (Role-Aware: Admins NEVER see Buy Now buttons)
function createBookCardHTML(book, options = false) {
  const user = getUser();
  const isAdmin = typeof options === "object" && options !== null
    ? Boolean(options.isAdmin)
    : isAdminUser(user);
  const isPurchased = typeof options === "object" && options !== null
    ? Boolean(options.isPurchased)
    : Boolean(options);

  const fallbackImg = "https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?w=500";
  const coverSrc = escapeHtml(book.image || fallbackImg);

  let statusTag = "";
  if (isAdmin) {
    statusTag = `<span class="book-status-tag bg-dark text-white">Admin Access</span>`;
  } else if (isPurchased) {
    statusTag = `<span class="book-status-tag bg-success text-white"><i class="fas fa-check me-1"></i>Owned</span>`;
  }

  const priceDisplay = isPurchased && !isAdmin
    ? `<span class="text-success fs-6 fw-bold"><i class="fas fa-check-circle me-1"></i>In Your Library</span>`
    : formatPrice(book.price);

  let primaryActionBtn = "";
  if (isAdmin) {
    primaryActionBtn = `
      <button type="button" class="btn btn-sm btn-success w-100" onclick="openPdfViewer(${book.id})">
        <i class="fas fa-book-reader me-1"></i> Read
      </button>
    `;
  } else if (isPurchased) {
    primaryActionBtn = `
      <button type="button" class="btn btn-sm btn-success w-100" onclick="downloadBook(${book.id})">
        <i class="fas fa-download me-1"></i> Download
      </button>
    `;
  } else {
    primaryActionBtn = `
      <button type="button" class="btn btn-sm btn-primary-custom w-100" onclick="buyBook(${book.id})">
        <i class="fas fa-shopping-cart me-1"></i> Buy Now
      </button>
    `;
  }

  return `
    <div class="col-sm-6 col-lg-4 col-xl-3 mb-4">
      <article class="book-card">
        <div class="book-cover-wrap">
          <span class="book-category-tag">${escapeHtml(book.category || "General")}</span>
          ${statusTag}
          <img src="${coverSrc}" class="book-cover-img" alt="${escapeHtml(book.title)} cover" loading="lazy" onerror="this.src='${fallbackImg}'">
        </div>
        <div class="book-card-body">
          <h3 class="book-title h5" title="${escapeHtml(book.title)}">${escapeHtml(book.title)}</h3>
          <p class="book-author">By ${escapeHtml(book.author)}</p>
          ${renderBookRatingHTML(book)}
          <div class="book-price">${priceDisplay}</div>
          <div class="book-card-footer mt-auto">
            <a href="book-details.html?id=${book.id}" class="btn btn-sm btn-outline-custom w-100">
              <i class="fas fa-eye me-1"></i> Details
            </a>
            ${primaryActionBtn}
          </div>
        </div>
      </article>
    </div>
  `;
}

// Global Purchase Action (Blocked for Admins)
async function buyBook(bookId) {
  const user = getUser();
  if (!user) {
    showToast("Please log in to purchase books.", "error");
    window.location.href = `login.html?redirect=${encodeURIComponent(`checkout.html?bookId=${bookId}`)}`;
    return;
  }

  if (isAdminUser(user)) {
    showToast("Administrators cannot purchase books. You already have full read and download access.", "info");
    return;
  }

  window.location.href = `checkout.html?bookId=${bookId}`;
}

// Global Download Action
async function downloadBook(bookId) {
  const token = getToken();
  if (!token) {
    showToast("Please log in to download.", "error");
    return;
  }

  try {
    showToast("Preparing PDF download...", "info");
    const response = await fetch(`${API_BASE}/api/downloads/${bookId}`, {
      headers: { "Authorization": `Bearer ${token}` }
    });

    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      throw new Error(err.message || "Download failed");
    }

    let filename = `EBook_${bookId}.pdf`;
    const disposition = response.headers.get("Content-Disposition") || "";
    const match = disposition.match(/filename\*?=(?:UTF-8''|")?([^";\n]+)"?/i);
    if (match && match[1]) {
      filename = decodeURIComponent(match[1].replace(/["']/g, "").trim());
    }

    const blob = await response.blob();
    const downloadUrl = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = downloadUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => window.URL.revokeObjectURL(downloadUrl), 5000);
    showToast("Download started successfully! 📥", "success");
  } catch (err) {
    showToast(err.message, "error");
  }
}

// Open PDF Inline in Browser Tab (Read Online)
async function openPdfViewer(bookId) {
  const token = getToken();
  if (!token) {
    showToast("Please log in to read books.", "error");
    return;
  }

  try {
    showToast("Opening PDF reader...", "info");
    const response = await fetch(`${API_BASE}/api/downloads/${bookId}?view=1`, {
      headers: { "Authorization": `Bearer ${token}` }
    });

    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      throw new Error(err.message || "Could not open PDF");
    }

    const blob = await response.blob();
    const blobUrl = window.URL.createObjectURL(blob);
    const opened = window.open(blobUrl, "_blank");
    if (!opened) {
      showToast("Popup blocked by browser. Use 'Download' instead.", "info");
    }
    setTimeout(() => window.URL.revokeObjectURL(blobUrl), 60000);
  } catch (err) {
    showToast(err.message, "error");
  }
}

// Fetch Categories Helper
async function fetchCategoriesList() {
  const data = await apiFetch("/api/categories");
  return data.categories || [];
}

// Auto Init Header on Load
document.addEventListener("DOMContentLoaded", () => {
  initAuthHeader();
});
