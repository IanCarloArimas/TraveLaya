import { allPlacesData, topPlaces, domesticPlaces, blogsData, heroImages, bataanPackagePrices } from './data.js';
import * as cloud from './cloud.js';
import { views, setRatingProvider, discountedPrice, escapeHtml, renderPlaceRow, renderFilterableCard, renderFooter, renderItineraryColumns, renderCompareTable, faqs, holdExpired, holdInner } from './views.js';
import { initChatbot } from './chatbot.js';

let selectedPlace = allPlacesData['bataan-3d2n'];
let selectedPackageType = 'day';
let selectedBataanPackage = 'A';
let selectedItinerary = '2D1N';
let slideshowInterval = null;
let detailSlideInterval = null;
let currentDetailSlideIndex = 0;
let appliedPromoDiscount = 0;
let appliedPromoName = '';
let isLoggedIn = false;
let currentUserEmail = null; 
let isAdmin = false;
let pendingPage = null;
let activePaymentRef = null;
let chosenPayMethod = '';
// Stars come from guest reviews; places with no reviews yet count as 5 stars.
const starCount = p => { const r = ratingFor(p.id); return r ? Math.round(r.avg) : 5; };
const placeSorters = {
  'price-asc': (a, b) => discountedPrice(a.numericPrice, a.discount) - discountedPrice(b.numericPrice, b.discount),
  'price-desc': (a, b) => discountedPrice(b.numericPrice, b.discount) - discountedPrice(a.numericPrice, a.discount),
  discount: (a, b) => (b.discount || 0) - (a.discount || 0),
  stars: (a, b) => starCount(b) - starCount(a) || (ratingFor(b.id)?.avg || 0) - (ratingFor(a.id)?.avg || 0)
};
let adminFilter = 'All';
let adminSort = 'booked';
let myBookingsSort = 'booked';
let myBookingsFilter = 'All';
let favorites = [];
let placeEdits = {};
let deletedPlaces = [];
let inquiries = [];
let reviews = [];
let compareIds = [];
let selectedBlogIndex = 0;
let adminCalMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);

let blockedDates = {};

const sampleAccounts = []; // filled from Supabase after login

window.navigateTo = navigateTo;
window.changeBookingDestination = changeBookingDestination;
window.viewPlaceDetail = viewPlaceDetail;
window.applyFilters = applyFilters;
window.resetFilters = resetFilters;
window.applyPromoCode = applyPromoCode;
window.plusDetailSlide = plusDetailSlide;
window.handleBookingSubmit = handleBookingSubmit;
window.handleNewsletterSubmit = handleNewsletterSubmit;
window.updateBookingTotal = updateBookingTotal;
window.basePackagePriceForUpdate = basePackagePriceForUpdate;
window.openLoginModal = openLoginModal;
window.closeLoginModal = closeLoginModal;
window.handleLoginSubmit = handleLoginSubmit;
window.switchToRegister = switchToRegister;
window.switchToLogin = switchToLogin;
window.handleRegisterSubmit = handleRegisterSubmit;
window.handleAuthAction = handleAuthAction;
window.approveBooking = approveBooking;
window.switchItinerary = switchItinerary;
window.switchBataanPackage = switchBataanPackage;
window.selectBookingItinerary = selectBookingItinerary;
window.selectBookingBataanPackage = selectBookingBataanPackage;
window.toggleDateAvailability = toggleDateAvailability;
window.cancelBooking = cancelBooking;
window.markRefunded = markRefunded;
window.declineRefund = declineRefund;
window.viewBookingDetails = viewBookingDetails;
window.togglePassword = togglePassword;
window.modifyBookingDate = modifyBookingDate;
window.withdrawDateChange = withdrawDateChange;
window.resolveDateChange = resolveDateChange;
window.payBooking = payBooking;
window.submitPaymentProof = submitPaymentProof;
window.selectPaymentMethod = selectPaymentMethod;
window.toggleFavorite = toggleFavorite;
window.setAdminFilter = setAdminFilter;
window.setAdminSort = setAdminSort;
window.setMyBookingsSort = setMyBookingsSort;
window.setMyBookingsFilter = setMyBookingsFilter;
window.closeReview = closeReview;
window.closeModal = closeModal;
window.submitDateChange = submitDateChange;
window.showVoucher = showVoucher;
window.viewProof = viewProof;
window.exportBookingsCsv = exportBookingsCsv;
window.adminCalNav = adminCalNav;
window.openPlaceForm = openPlaceForm;
window.savePlace = savePlace;
window.submitInquiry = submitInquiry;
window.setInquiryStatus = setInquiryStatus;
window.replyToInquiry = replyToInquiry;
window.deletePlace = deletePlace;
window.toggleCompare = toggleCompare;
window.clearCompare = clearCompare;
window.showCompare = showCompare;
window.copyText = copyText;
window.openReviewForm = openReviewForm;
window.submitReview = submitReview;
window.completeBooking = completeBooking;

// ---------- Supabase persistence ----------
const FAV_KEY = 'travelaya-favorites';
let usage = [];
let currentUser = null;
let currentPageKey = 'home';
let pageRendered = false;
let syncing = false, syncAgain = false, syncPromise = Promise.resolve();

const cloudState = () => ({ accounts: sampleAccounts, blockedDates, favorites, placeEdits, deletedPlaces, inquiries, reviews, user: currentUser });
const dataSig = () => JSON.stringify([sampleAccounts, blockedDates, usage, reviews, inquiries, placeEdits]);

function persist() {
  if (!currentUser) { try { localStorage.setItem(FAV_KEY, JSON.stringify(favorites)); } catch (e) {} }
  if (!cloud.configured) return;
  syncAgain = true;
  if (!syncing) syncPromise = runSync();
}
async function runSync() {
  syncing = true;
  try {
    while (syncAgain) { syncAgain = false; await cloud.push(cloudState()); }
  } catch (e) {
    console.error(e);
    syncAgain = false;
    const noSlots = /slots? left|fully booked/i.test(e.message || '');
    toast(noSlots ? e.message : `Could not save your changes: ${e.message || 'unknown error'}. Reloading the latest data.`, 'warn');
    try { await loadAll(); navigateTo(noSlots ? 'booking' : currentPageKey, { fresh: true }); } catch (e2) { console.error(e2); }
  } finally { syncing = false; }
}
async function flush() { syncAgain = true; if (!syncing) syncPromise = runSync(); await syncPromise; }

function applyPublic(p) {
  blockedDates = {};
  p.blocked.forEach(r => { (blockedDates[r.place_id] = blockedDates[r.place_id] || []).push(r.blocked_on); });
  placeEdits = {};
  p.placeEdits.forEach(r => { placeEdits[r.place_id] = r.data; allPlacesData[r.place_id] = r.data; });
  deletedPlaces = p.deleted;
  deletedPlaces.forEach(id => { delete allPlacesData[id]; });
  reviews = p.reviews;
  usage = p.usage;
  if (!allPlacesData[selectedPlace.id]) selectedPlace = Object.values(allPlacesData)[0] || selectedPlace;
}
function applyUser(u) {
  sampleAccounts.splice(0, sampleAccounts.length);
  let anonFavs = [];
  try { anonFavs = JSON.parse(localStorage.getItem(FAV_KEY) || '[]'); } catch (e) {}
  if (!u) {
    isLoggedIn = false; currentUserEmail = null; isAdmin = false; currentUser = null;
    inquiries = [];
    favorites = Array.isArray(anonFavs) ? anonFavs : [];
    cloud.setBaseline(cloudState());
    return;
  }
  sampleAccounts.push(...u.accounts);
  currentUser = { id: u.id, email: u.email, name: u.name, isAdmin: u.isAdmin };
  isLoggedIn = true; currentUserEmail = u.email; isAdmin = u.isAdmin;
  inquiries = u.inquiries;
  favorites = u.favorites;
  cloud.setBaseline(cloudState());
  if (anonFavs.length) {
    favorites = [...new Set([...u.favorites, ...anonFavs])];
    try { localStorage.removeItem(FAV_KEY); } catch (e) {}
  }
}
async function loadAll() {
  const [p, u] = await Promise.all([cloud.fetchPublic(), cloud.fetchUser()]);
  applyPublic(p);
  applyUser(u);
}
async function bootstrap() {
  const c = document.getElementById('app-content');
  if (c) c.innerHTML = '<div class="main-container"><p style="padding:40px 0;color:#64748b">Loading…</p></div>';
  if (!cloud.configured) { console.warn('Supabase is not configured. Edit config.js.'); return; }
  try { await loadAll(); } catch (e) { console.error(e); toast('Could not reach the server. Check your connection and refresh the page.', 'warn'); }
}

function placeToasts(box) {
  if (openDialogEl()) {
    box.style.top = 'auto';
    box.style.bottom = '16px';
    return;
  }
  const h = document.querySelector('header.navbar');
  const r = h ? h.getBoundingClientRect() : null;
  box.style.bottom = 'auto';
  box.style.top = (r && r.bottom > 0 ? Math.round(r.bottom) + 8 : 12) + 'px';
}

function toast(message, type) {
  let box = document.getElementById('toast-container');
  if (!box) {
    box = document.createElement('div');
    box.id = 'toast-container';
    box.setAttribute('aria-live', 'polite');
    box.style.cssText = 'position:fixed;right:20px;z-index:3000;display:flex;flex-direction:column;gap:10px;max-width:360px';
    document.body.appendChild(box);
  }
  placeToasts(box);
  const warn = (type || (/^(⚠️|❌|✕)|invalid|sorry|please|denied|already|blocked|at least/i.test(message) ? 'warn' : 'ok')) === 'warn';
  const t = document.createElement('div');
  t.setAttribute('role', warn ? 'alert' : 'status');
  t.style.cssText = `display:flex;align-items:flex-start;gap:8px;background:#fff;border-left:5px solid ${warn ? '#e53e3e' : '#38a169'};padding:12px 8px 12px 16px;border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.18);font-size:14px;color:#1b263b`;
  const text = document.createElement('span');
  text.style.cssText = 'flex:1;white-space:pre-line';
  text.textContent = message;
  const close = document.createElement('button');
  close.type = 'button';
  close.setAttribute('aria-label', 'Dismiss notification');
  close.textContent = '\u00d7';
  close.style.cssText = 'background:none;border:0;font-size:22px;line-height:1;cursor:pointer;color:#475569;min-width:32px;min-height:32px;padding:0;border-radius:6px';
  close.onclick = e => { e.stopPropagation(); t.remove(); };
  t.append(text, close);
  box.appendChild(t);
  setTimeout(() => t.remove(), warn ? 8000 : 4500);
}

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const ERR_ANCHOR = { 'booking-date': 'booking-calendar', 'guest-contact': 'guest-contact-wrap', 'inq-contact': 'inq-contact-wrap' };

function readPhone(id) {
  return { cc: document.getElementById(id + '-cc')?.value || '+63', n: (document.getElementById(id)?.value || '').replace(/\D/g, '') };
}
function phoneError(p) {
  if (!p.n) return 'Enter your contact number.';
  if (p.cc === '+63') return /^9\d{9}$/.test(p.n.replace(/^0/, '')) ? null : 'Enter a valid Philippine mobile number, like 9123456789.';
  return p.n.length >= 6 && p.n.length <= 12 ? null : 'Enter a valid number (6 to 12 digits).';
}
const formatPhone = p => `${p.cc} ${p.cc === '+63' ? p.n.replace(/^0/, '') : p.n}`;

function errAnchor(el) {
  return document.getElementById(ERR_ANCHOR[el.id]) || el.closest('label') || el;
}
function showFieldError(id, message) {
  const el = document.getElementById(id);
  if (!el) return;
  const anchor = errAnchor(el);
  let err = document.getElementById(id + '-error');
  if (!err) {
    err = document.createElement('div');
    err.id = id + '-error';
    err.className = 'field-error';
    err.setAttribute('role', 'alert');
    anchor.insertAdjacentElement('afterend', err);
  }
  err.textContent = message;
  el.setAttribute('aria-invalid', 'true');
  el.setAttribute('aria-describedby', id + '-error');
  if (ERR_ANCHOR[el.id] && anchor !== el) anchor.classList.add('has-error');
}
function clearFieldError(id) {
  const el = document.getElementById(id);
  document.getElementById(id + '-error')?.remove();
  if (!el) return;
  el.removeAttribute('aria-invalid');
  el.removeAttribute('aria-describedby');
  errAnchor(el).classList.remove('has-error');
}
function clearAllErrors(root) {
  (root || document).querySelectorAll('.field-error').forEach(e => clearFieldError(e.id.replace(/-error$/, '')));
}
function failFields(list) {
  const bad = list.filter(Boolean);
  if (!bad.length) return false;
  bad.forEach(([id, msg]) => showFieldError(id, msg));
  const first = document.getElementById(bad[0][0]);
  const target = first && first.type === 'hidden' ? document.querySelector('#booking-calendar button:not([disabled])') : first && first.tagName === 'FIELDSET' ? first.querySelector('input') : first;
  if (target) { target.scrollIntoView({ block: 'center' }); target.focus({ preventScroll: true }); }
  return true;
}

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
const lastFocus = {};
function focusables(m) { return [...m.querySelectorAll(FOCUSABLE)].filter(el => el.offsetParent !== null); }
function openDialogEl() {
  const app = document.getElementById('app-modal');
  if (app) return app;
  return ['login-modal', 'review-modal'].map(id => document.getElementById(id)).find(m => m && m.style.display === 'flex') || null;
}
function enterModal(m, firstSelector) {
  lastFocus[m.id] = document.activeElement;
  m.setAttribute('role', 'dialog');
  m.setAttribute('aria-modal', 'true');
  m.setAttribute('tabindex', '-1');
  const h = m.querySelector('h2');
  if (h) { h.id = h.id || m.id + '-title'; m.setAttribute('aria-labelledby', h.id); m.removeAttribute('aria-label'); }
  setTimeout(() => {
    (m.querySelector(firstSelector || '[data-autofocus]') || focusables(m)[0] || m).focus({ preventScroll: true });
    const box = m.firstElementChild;
    if (box) box.scrollTop = 0;
  }, 0);
}
function leaveModal(id) {
  const el = lastFocus[id];
  delete lastFocus[id];
  if (el && document.contains(el)) el.focus({ preventScroll: true });
}
function trapTab(e) {
  const m = openDialogEl();
  if (!m) return;
  const f = focusables(m);
  if (!f.length) { e.preventDefault(); m.focus(); return; }
  const first = f[0], last = f[f.length - 1];
  if (!m.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
  else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
}

function openModal(html, maxWidth) {
  closeModal();
  const m = document.createElement('div');
  m.id = 'app-modal';
  m.setAttribute('role', 'dialog');
  m.setAttribute('aria-modal', 'true');
  m.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:2000;display:flex;justify-content:center;align-items:center;padding:16px';
  m.innerHTML = `<div style="background:#fff;border-radius:16px;padding:26px;width:100%;max-width:${maxWidth || '400px'};max-height:90vh;overflow:auto;box-shadow:0 10px 30px rgba(0,0,0,.2)">${html}</div>`;
  m.addEventListener('mousedown', e => { if (e.target === m) closeModal(); });
  document.body.appendChild(m);
  document.documentElement.style.overflow = 'hidden'; // keep the page behind the dialog still
  enterModal(m);
  return m;
}

function closeModal() {
  const m = document.getElementById('app-modal');
  if (m) { m.remove(); document.documentElement.style.overflow = ''; leaveModal('app-modal'); if (m._onClose) m._onClose(); }
  calPlaceId = null; calMin = null; calMonth = null; calExclude = null;
}

function confirmDialog(message, confirmText = 'Confirm', danger = false) {
  return new Promise(resolve => {
    const m = openModal(`<p style="font-size:15px;color:#1b263b;margin:0 0 18px;line-height:1.5">${escapeHtml(message)}</p>
      <div class="action-buttons" style="margin-top:0"><button class="btn btn-cancel" data-v="0">Cancel</button><button class="btn" data-v="1" style="background:${danger ? '#131c38' : '#e0415a'};color:#fff">${escapeHtml(confirmText)}</button></div>`);
    m._onClose = () => resolve(false);
    m.addEventListener('click', e => {
      const b = e.target.closest('button[data-v]'); if (b) m._onClose = null;
      if (!b) return;
      closeModal();
      resolve(b.dataset.v === '1');
    });
  });
}

let suppressHash = false;
const KNOWN_PAGES = ['home', 'places', 'booking', 'blogs', 'faq', 'policies', 'blog', 'inquiry', 'myBookings', 'admin', 'payment'];

function hashFor(pageKey) {
  if (pageKey === 'blog') return `#/blog/${selectedBlogIndex}`;
  return (pageKey === 'detail' || pageKey === 'booking') ? `#/${pageKey}/${selectedPlace.id}` : `#/${pageKey}`;
}

const PAGE_TITLES = { home: 'Home', places: 'Places', booking: 'Booking', blogs: 'Blogs', faq: 'FAQ', policies: 'Policies', inquiry: 'Group & custom trips', myBookings: 'My Bookings', admin: 'Admin Dashboard', payment: 'Payment' };
function setPageTitle(pageKey) {
  let t = PAGE_TITLES[pageKey] || '';
  if (pageKey === 'detail' && selectedPlace) t = selectedPlace.name;
  else if (pageKey === 'booking' && selectedPlace) t = 'Book ' + selectedPlace.name;
  else if (pageKey === 'blog' && blogsData[selectedBlogIndex]) t = blogsData[selectedBlogIndex].title;
  document.title = t ? `${t} | TraveLaya` : 'TraveLaya';
}

// Scroll jumps are instant (the page uses smooth scrolling for anchors); each history entry remembers its own scroll position.
function jumpTo(y) { window.scrollTo({ top: y || 0, left: 0, behavior: 'instant' }); }
function saveScroll() {
  try { history.replaceState({ ...(history.state || {}), y: window.scrollY }, ''); } catch (e) { /* ignore */ }
}

function showNotFound(message) {
  const container = document.getElementById('app-content');
  if (!container) return;
  closeModal();
  container.innerHTML = views.getNotFoundView(message);
  pageRendered = true;
  currentPageKey = 'notfound';
  document.querySelectorAll('.nav-btn').forEach(btn => { btn.classList.remove('active'); btn.removeAttribute('aria-current'); });
  document.title = 'Page not found | TraveLaya';
  jumpTo(0);
  container.setAttribute('tabindex', '-1');
  container.focus({ preventScroll: true });
}

function routeFromHash() {
  const [page, id] = location.hash.replace(/^#\/?/, '').split('/');
  const container = document.getElementById('app-content');
  const y = history.state && typeof history.state.y === 'number' ? history.state.y : 0;
  if (!page) { if (!container || !container.innerHTML.trim()) navigateTo('home', { fromHash: true }); return; }
  if (page !== 'detail' && !KNOWN_PAGES.includes(page)) { showNotFound('We could not find that page. The link may be mistyped or the page may have moved.'); return; }
  if ((page === 'detail' || page === 'booking') && id && !allPlacesData[id]) { showNotFound('We could not find that trip. It may no longer be available.'); return; }
  if (page === 'blog') {
    const n = id === undefined ? 0 : (/^\d+$/.test(id) ? parseInt(id, 10) : -1);
    if (!blogsData[n]) { showNotFound('We could not find that article.'); return; }
    selectedBlogIndex = n;
  }
  if (allPlacesData[id] && (page === 'detail' || page === 'booking')) selectedPlace = allPlacesData[id];
  const anchored = page === 'policies' && ['cancellations', 'refunds', 'terms', 'privacy'].includes(id);
  navigateTo(page, { fromHash: true, restoreY: y, anchor: anchored ? id : '', keepHash: anchored });
}

function findBooking(ref) {
  for (const user of sampleAccounts) {
    const b = (user.bookings || []).find(x => x.referenceId === ref);
    if (b) return { user, b };
  }
  return null;
}
function ownBooking(ref) {
  const f = findBooking(ref);
  return f && currentUserEmail && f.user.email.toLowerCase() === currentUserEmail.toLowerCase() ? f : null;
}

function showVoucher(ref) {
  const f = ownBooking(ref);
  if (!f || !String(f.b.status).includes('Approved')) return;
  const b = f.b;
  const row = (k, val) => `<div style="display:flex;justify-content:space-between;gap:12px;padding:6px 0;border-bottom:1px solid #edf2f7;font-size:13px"><span style="color:#64748b">${k}</span><strong style="text-align:right">${escapeHtml(val)}</strong></div>`;
  const guests = `${b.adults} adult(s)` + (Number(b.children) ? `, ${b.children} child(ren)` : '');
  openModal(`<div style="text-align:center;margin-bottom:10px"><div style="font-weight:700;font-style:italic;color:#c0293f;font-size:22px">TraveLaya</div>
    <h2 style="margin:4px 0 2px;color:#131c38;font-size:18px">Booking Voucher</h2><div style="font-size:12px;color:#38a169;font-weight:700">CONFIRMED</div></div>`
    + row('Reference', b.referenceId) + row('Guest', b.name) + row('Destination', b.destination) + row('Package', b.packageType)
    + row('Travel date', b.date) + (b.pickupPoint ? row('Pickup', `${b.pickupPoint} at ${b.pickupTime}`) : '') + row('Guests', guests) + row('Add-ons', (b.addons || []).join(', ') || 'None') + row('Total paid', b.total)
    + `<p style="font-size:11px;color:#64748b;line-height:1.5">Present this voucher with a valid ID. For pickup details or changes, contact support@travelaya.com.</p>
    <div class="action-buttons no-print"><button class="btn btn-cancel" onclick="closeModal()">Close</button><button class="btn btn-continue" onclick="window.print()">Print / Save as PDF</button></div>`);
}

function viewBookingDetails(ref) {
  if (!isAdmin) return;
  const f = findBooking(ref);
  if (!f) return;
  const { user, b } = f;
  const e = escapeHtml;
  const fmt = iso => iso ? new Date(iso).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' }) : '';
  const adults = Number(b.adults) || 0;
  const kids = Number(b.children) || 0;
  const ages = Array.isArray(b.childAges) ? b.childAges : [];
  const under3 = ages.filter(x => x === '0-2 yrs').length;
  const kidsLine = kids ? `${kids} child${kids === 1 ? '' : 'ren'}` + (ages.length ? ` (${kids - under3} aged 3-11, ${under3} aged 0-2)` : '') : '';
  const row = (label, value) => value ? `<tr><td style="padding:7px 12px 7px 0;color:#64748b;font-size:13px;vertical-align:top;white-space:nowrap">${label}</td><td style="padding:7px 0;color:#1b263b;font-size:13px;font-weight:600">${value}</td></tr>` : '';
  const section = (title, rows) => `<h4 style="margin:18px 0 4px;font-size:12px;letter-spacing:.5px;text-transform:uppercase;color:#c0293f">${title}</h4><table style="border-collapse:collapse;width:100%">${rows}</table>`;
  const refund = b.refund ? (b.refund.status === 'Refunded'
    ? `Refunded ₱${Number(b.refund.amount).toLocaleString()} on ${e(fmt(b.refund.refundedAt))}`
    : `Pending: ₱${Number(b.refund.amount).toLocaleString()} (${e(String(b.refund.percent ?? ''))}% of amount paid)`) : '';
  const html = `
    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap">
      <div><span style="background:#131c38;color:#fff;font-size:11px;font-weight:700;padding:3px 8px;border-radius:4px">${e(b.referenceId)}</span>
      <h2 style="margin:8px 0 2px;font-size:20px;color:#131c38">${e(b.destination)}</h2></div>
      <strong style="font-size:22px;color:#c0293f">${e(b.total)}</strong>
    </div>
    <p style="margin:4px 0 0;font-size:13px;font-weight:700;color:#b7791f">${e(b.completed ? 'Completed' : b.status)}</p>
    ${section('Customer', row('Account name', e(user.name)) + row('Account email', e(user.email)) + row('Guest name', e(b.name)) + row('Contact number', e(b.contact)))}
    ${section('Trip', row('Package', e(b.packageType)) + row('Travel date', e(b.date)) + row('Guests', `${adults} adult${adults === 1 ? '' : 's'}${kidsLine ? ', ' + e(kidsLine) : ''}`) + row('Pickup', b.pickupPoint ? `${e(b.pickupPoint)} at ${e(b.pickupTime)}` : '') + row('Add-ons', Array.isArray(b.addons) && b.addons.length ? e(b.addons.join(', ')) : '') + row('Promo code', e(b.promo)) + (b.changeRequest ? row('Date change requested', `${e(b.changeRequest.date)} (awaiting approval)`) : ''))}
    ${section('Payment', row('Method', e(b.paymentMethod)) + row('Reference no.', e(b.paymentRef)) + row('Total', e(b.total)) + row('Refund', refund))}
    ${b.paymentProof ? `<img id="bd-proof" alt="Payment receipt" data-ref="${e(b.referenceId)}" onclick="viewProof(this.dataset.ref)" style="display:block;max-width:160px;margin-top:10px;border-radius:8px;border:1px solid #cbd5e0;cursor:zoom-in" />` : ''}
    ${section('Timeline', row('Booked', e(fmt(b.createdAt))) + row('Cancelled', e(fmt(b.cancelledAt))) + row('Completed', e(fmt(b.completedAt))))}
    <div class="action-buttons"><button class="btn btn-cancel" onclick="closeModal()">Close</button></div>`;
  openModal(html, '560px');
  if (b.paymentProof) cloud.receiptUrl(b.paymentProof).then(u => { const im = document.getElementById('bd-proof'); if (im && u) im.src = u; });
}

async function viewProof(ref) {
  const f = findBooking(ref);
  if (!f || !f.b.paymentProof || !(isAdmin || ownBooking(ref))) return;
  const url = await cloud.receiptUrl(f.b.paymentProof);
  if (!url) { toast('Could not load the receipt image.', 'warn'); return; }
  openModal(`<img src="${escapeHtml(url)}" alt="Payment receipt" style="max-width:100%;border-radius:8px" /><div class="action-buttons"><button class="btn btn-cancel" onclick="closeModal()">Close</button></div>`);
}

function exportBookingsCsv() {
  if (!isAdmin) return;
  const cols = ['referenceId', 'name', 'userEmail', 'contact', 'destination', 'packageType', 'date', 'adults', 'children', 'addons', 'promo', 'total', 'pickupPoint', 'pickupTime', 'paymentMethod', 'paymentRef', 'status', 'completed', 'refundStatus', 'refundAmount'];
  const esc = val => { let s = Array.isArray(val) ? val.join('; ') : String(val ?? ''); if (/^[=+\-@\t\r]/.test(s) && !/^\+\d[\d ]+$/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
  const rows = [cols.join(',')];
  sampleAccounts.forEach(u => (u.bookings || []).forEach(b => rows.push(cols.map(c => esc(c === 'userEmail' ? u.email : c === 'completed' ? (b.completed ? 'Yes' : 'No') : c === 'refundStatus' ? (b.refund ? b.refund.status : '') : c === 'refundAmount' ? (b.refund ? b.refund.amount : '') : b[c])).join(','))));
  const url = URL.createObjectURL(new Blob(['\ufeff' + rows.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url; link.download = `travelaya-bookings-${getLocalDateString()}.csv`;
  document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Re-draws a page without jumping back to the top.
function rerenderInPlace(pageKey) {
  const y = window.scrollY;
  navigateTo(pageKey, { fresh: true });
  jumpTo(y);
}

function adminCalNav(n) {
  adminCalMonth = new Date(adminCalMonth.getFullYear(), adminCalMonth.getMonth() + n, 1);
  const y = window.scrollY;
  navigateTo('admin', { fresh: true });
  jumpTo(y);
}

function submitInquiry() {
  const g = k => document.getElementById('inq-' + k)?.value.trim() || '';
  const strip = s => s.replace(/[<>"]/g, '');
  const name = strip(g('name')), email = g('email'), phone = readPhone('inq-contact'), contact = formatPhone(phone), size = parseInt(g('size'), 10);
  clearAllErrors(document.getElementById('app-content'));
  if (failFields([
    !name ? ['inq-name', 'Enter your full name.'] : null,
    !email ? ['inq-email', 'Enter your email address.'] : !EMAIL_RE.test(email) ? ['inq-email', 'Enter a valid email, like name@example.com.'] : null,
    phoneError(phone) ? ['inq-contact', phoneError(phone)] : null,
    !g('destination') ? ['inq-destination', 'Choose a destination.'] : null,
    !(size >= 1) ? ['inq-size', 'Enter how many people are traveling (at least 1).'] : null,
    g('date') && g('date') < getLocalDateString() ? ['inq-date', 'Choose a travel date that is today or later.'] : null,
    !g('message') ? ['inq-message', 'Tell us a little about the trip you have in mind.'] : null
  ])) return;
  let id;
  do { id = 'INQ-' + Math.floor(100000 + Math.random() * 900000); } while (inquiries.some(i => i.id === id));
  inquiries.unshift({ id, createdAt: new Date().toISOString(), name, email, contact, destination: g('destination'), date: g('date'), groupSize: size, tripType: g('type'), budget: parseInt(g('budget'), 10) || '', message: g('message').slice(0, 1000), status: 'New', userId: currentUser ? currentUser.id : null, reply: '', repliedAt: '' });
  persist();
  toast(`Thank you! Your inquiry ${id} was sent. We will contact you at ${email}.`);
  navigateTo('home');
}

function replyToInquiry(id) {
  const i = inquiries.find(x => x.id === id);
  const box = document.getElementById('inq-reply-' + id);
  if (!isAdmin || !i || !box) return;
  const text = box.value.trim().slice(0, 1000);
  if (!text) { toast('Write a reply first.'); box.focus(); return; }
  i.reply = text;
  i.repliedAt = new Date().toISOString();
  if (i.status === 'New') i.status = 'Contacted';
  persist();
  toast(`Reply saved for ${i.id}.`);
  const y = window.scrollY;
  navigateTo('admin');
  jumpTo(y);
}

function setInquiryStatus(id, status) {
  const i = inquiries.find(x => x.id === id);
  if (!isAdmin || !i || !['New', 'Contacted', 'Closed'].includes(status)) return;
  i.status = status;
  persist();
  const y = window.scrollY;
  navigateTo('admin');
  jumpTo(y);
}

const lines = t => t.split('\n').map(s => s.trim()).filter(Boolean);
const cleanText = s => String(s ?? '').replace(/[<>"]/g, '').trim();
const okImage = u => /^https?:\/\/[^\s'"()<>]+$/i.test(u) || /^images\/[A-Za-z0-9_\-\/]+\.(jpe?g|png|webp|gif|svg)$/i.test(u);

function openPlaceForm(id) {
  if (!isAdmin) return;
  const p = (id && allPlacesData[id]) || {};
  const hasVariants = !!(p.itineraryPackageA || p.itineraryPackageB || p.itineraryPackageC || p.itinerary2D1N || p.itinerary3D2N);
  const box = 'width:100%;padding:8px;border:1px solid #cbd5e0;border-radius:8px;box-sizing:border-box;margin:4px 0 10px;font-size:13px;font-family:inherit';
  const lab = 'display:block;font-size:12px;font-weight:600;color:#4a5568';
  const inp = (k, label, val, type = 'text') => `<label style="${lab}">${label}<input id="pf-${k}" type="${type}" value="${escapeHtml(val ?? '')}" style="${box}" /></label>`;
  const ta = (k, label, hint, val, rows) => `<label style="${lab}">${label} <span style="font-weight:400;color:#718096">${hint}</span><textarea id="pf-${k}" rows="${rows}" style="${box}">${escapeHtml(val)}</textarea></label>`;
  const stars = p.stars ? (p.stars.match(/★/g) || []).length : 5;
  openModal(`<h2 style="margin:0 0 12px;color:#131c38;font-size:18px">${id ? 'Edit' : 'Add'} destination</h2>`
    + inp('name', 'Name', p.name) + inp('location', 'Location (include "Philippines" to list it under Domestic on Home)', p.location)
    + inp('price', 'Price per adult (PHP)', p.numericPrice, 'number') + inp('discount', 'Discount % (0-90)', p.discount ?? 0, 'number') + inp('stars', 'Stars (1-5)', stars, 'number')
    + inp('category', 'Category (e.g. Nature, Heritage)', p.category) + inp('duration', 'Duration (e.g. 2D1N)', p.duration)
    + inp('packageType', 'Package type (Full Stay or Day Trip)', p.packageType || 'Full Stay') + inp('image', 'Image (https:// link or images/file.jpg)', p.image)
    + inp('capacity', 'Max guests per travel date', p.capacity ?? DEFAULT_CAPACITY, 'number')
    + ta('besttime', 'Best time to visit / weather note', '(optional)', p.bestTime || '', 3)
    + ta('description', 'Description', '', p.description || '', 4)
    + ta('amenities', 'Included amenities', '(one per line)', (p.amenities || []).join('\n'), 4)
    + ta('landmarks', 'Landmarks', '(one per line: Name | image link or images/file.jpg | description)', (p.landmarks || []).map(l => `${l.name} | ${l.image} | ${l.desc || ''}`).join('\n'), 4)
    + ta('addons', 'Add-ons', '(one per line: Name | price)', (p.addons || []).map(x => `${x.name} | ${x.price}`).join('\n'), 3)
    + (hasVariants ? '<p style="font-size:12px;color:#718096">This destination has package-specific itineraries, which are edited in data.js.</p>'
      : ta('itinerary', 'Itinerary', '(one stop per line: Day | Time | Title | Details)', (p.itinerary || []).map(i => `${i.dayGroup || 'Day 1'} | ${i.day} | ${i.title} | ${i.details || ''}`).join('\n'), 6))
    + `<div class="action-buttons"><button class="btn btn-cancel" onclick="closeModal()">Cancel</button><button class="btn btn-continue" data-id="${escapeHtml(id || '')}" onclick="savePlace(this.dataset.id)">Save</button></div>`);
}

function savePlace(id) {
  if (!isAdmin) return;
  const val = k => document.getElementById('pf-' + k)?.value.trim() || '';
  const price = parseInt(val('price'), 10), discount = parseInt(val('discount'), 10) || 0, n = Math.min(5, Math.max(1, parseInt(val('stars'), 10) || 5));
  const name = cleanText(val('name')), location = cleanText(val('location'));
  clearAllErrors(document.getElementById('app-modal'));
  if (failFields([!name ? ['pf-name', 'Enter a destination name.'] : null, !location ? ['pf-location', 'Enter a location.'] : null])) return;
  if (!(price > 0)) { failFields([['pf-price', 'Enter a price greater than 0.']]); return; }
  if (discount < 0 || discount > 90) { failFields([['pf-discount', 'Discount must be between 0 and 90.']]); return; }
  const capacity = parseInt(val('capacity'), 10);
  if (!(capacity >= 1 && capacity <= 500)) { failFields([['pf-capacity', 'Enter a number from 1 to 500.']]); return; }
  const image = val('image');
  if (image && !okImage(image)) { failFields([['pf-image', 'Use an https:// link or a file path like images/photo.jpg (no spaces or quotes).']]); return; }
  const landmarks = [], addons = [], itinerary = [];
  const parts = l => l.split('|').map(s => s.trim());
  for (const [i, l] of lines(val('landmarks')).entries()) {
    const [nm, img, desc] = parts(l);
    if (!nm || !okImage(img || '')) { failFields([['pf-landmarks', `Line ${i + 1} needs: Name | image (link or images/file.jpg) | description`]]); return; }
    landmarks.push({ name: cleanText(nm), price: 0, image: img, desc: cleanText(desc) });
  }
  for (const [i, l] of lines(val('addons')).entries()) {
    const [nm, pr] = parts(l);
    if (!nm || !(parseInt(pr, 10) >= 0)) { failFields([['pf-addons', `Line ${i + 1} needs: Name | price`]]); return; }
    addons.push({ name: cleanText(nm), price: parseInt(pr, 10) });
  }
  const hasItin = !!document.getElementById('pf-itinerary');
  if (hasItin) for (const [i, l] of lines(val('itinerary')).entries()) {
    const [day, time, title, ...rest] = parts(l);
    if (!day || !time || !title) { failFields([['pf-itinerary', `Line ${i + 1} needs: Day | Time | Title | Details`]]); return; }
    itinerary.push({ dayGroup: cleanText(day), day: cleanText(time), title: cleanText(title), details: cleanText(rest.join(' | ')) });
  }
  let pid = id;
  if (!pid) {
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'place';
    pid = slug; let k = 2;
    while (allPlacesData[pid] || deletedPlaces.includes(pid)) pid = `${slug}-${k++}`;
  }
  const base = allPlacesData[pid] || { badge: 'New' };
  const place = { ...base, id: pid, name, location, numericPrice: price, price: '₱' + price.toLocaleString(), discount, stars: '★'.repeat(n) + '☆'.repeat(5 - n), category: cleanText(val('category')) || 'Nature', duration: cleanText(val('duration')) || '1 day', packageType: cleanText(val('packageType')) || 'Full Stay', image: image || base.image || heroImages[0], capacity, bestTime: cleanText(val('besttime')), description: cleanText(val('description')), amenities: lines(val('amenities')).map(cleanText), landmarks, addons };
  if (hasItin) place.itinerary = itinerary;
  allPlacesData[pid] = place;
  placeEdits[pid] = place;
  deletedPlaces = deletedPlaces.filter(x => x !== pid);
  persist();
  closeModal();
  navigateTo('admin');
  toast(`${place.name} saved.`);
}

async function deletePlace(id) {
  if (!isAdmin || !allPlacesData[id]) return;
  if (Object.keys(allPlacesData).length <= 1) { toast('You need at least one destination.'); return; }
  if (!(await confirmDialog(`Delete "${allPlacesData[id].name}"? Existing bookings are kept.`, 'Delete', true))) return;
  delete allPlacesData[id];
  delete placeEdits[id];
  compareIds = compareIds.filter(x => x !== id);
  if (!deletedPlaces.includes(id)) deletedPlaces.push(id);
  if (selectedPlace.id === id) selectedPlace = Object.values(allPlacesData)[0];
  persist();
  navigateTo('admin');
}

// Share of the amount paid that is returned on cancellation. Edit to match your refund policy.
const REFUND_PERCENT = 70;

async function cancelBooking(ref) {
  const f = ownBooking(ref);
  if (!f) return;
  const paid = String(f.b.status).includes('Approved') || String(f.b.status).startsWith('Payment');
  const paidAmount = parseInt(String(f.b.total).replace(/[^0-9]/g, ''), 10) || 0;
  const refundAmount = Math.round(paidAmount * REFUND_PERCENT / 100);
  const verified = String(f.b.status).includes('Approved');
  const msg = paid && refundAmount > 0
    ? (verified
        ? `Cancel booking ${ref}? This cannot be undone. A refund request of ₱${refundAmount.toLocaleString()} (${REFUND_PERCENT}% of your payment) will be sent to our admin team for processing.`
        : `Cancel booking ${ref}? This cannot be undone. Your payment is still being verified. Our team will check it first, and if it was received, ₱${refundAmount.toLocaleString()} (${REFUND_PERCENT}% of your payment) will be refunded.`)
    : `Cancel booking ${ref}? This cannot be undone.`;
  if (!(await confirmDialog(msg, 'Cancel booking', true))) return;
  f.b.status = 'Cancelled';
  f.b.cancelledAt = new Date().toISOString();
  delete f.b.changeRequest;
  if (paid && refundAmount > 0) {
    f.b.refund = { status: 'Pending', amount: refundAmount, percent: REFUND_PERCENT, verified, requestedAt: new Date().toISOString() };
  }
  persist();
  navigateTo('myBookings');
  toast(f.b.refund ? 'Booking cancelled. Your refund request was sent to the admin team.' : 'Booking cancelled.');
}

function togglePassword(id, btn) {
  const input = document.getElementById(id);
  if (!input) return;
  const show = input.type === 'password';
  input.type = show ? 'text' : 'password';
  btn.textContent = show ? 'Hide' : 'Show';
  btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
  btn.setAttribute('aria-pressed', String(show));
}

async function declineRefund(email, ref) {
  if (!isAdmin) return;
  const user = sampleAccounts.find(acc => acc.email.toLowerCase() === String(email).toLowerCase());
  const b = user && (user.bookings || []).find(x => x.referenceId === ref);
  if (!b || !b.refund || b.refund.status !== 'Pending') return;
  if (!(await confirmDialog(`No payment was received for ${ref}? The customer will see that no refund applies.`, 'Payment not received', true))) return;
  b.refund.status = 'Declined';
  b.refund.declinedAt = new Date().toISOString();
  persist();
  navigateTo('admin');
  toast(`Refund request for ${ref} declined.`);
}

async function markRefunded(email, ref) {
  if (!isAdmin) return;
  const user = sampleAccounts.find(acc => acc.email.toLowerCase() === String(email).toLowerCase());
  const b = user && (user.bookings || []).find(x => x.referenceId === ref);
  if (!b || !b.refund || b.refund.status !== 'Pending') return;
  if (!(await confirmDialog(`Mark the ₱${b.refund.amount.toLocaleString()} refund for ${ref} as sent to ${user.name}?`, 'Mark as refunded', false))) return;
  b.refund.status = 'Refunded';
  b.refund.refundedAt = new Date().toISOString();
  persist();
  navigateTo('admin');
  toast(`Refund for ${ref} marked as completed.`);
}

function placeIdOf(b) {
  if (b.placeId && allPlacesData[b.placeId]) return b.placeId;
  return Object.keys(allPlacesData).find(id => b.destination.startsWith(allPlacesData[id].name));
}

const DEFAULT_CAPACITY = 20;
function capacityOf(placeId) {
  const n = Number(allPlacesData[placeId] && allPlacesData[placeId].capacity);
  return n >= 1 ? n : DEFAULT_CAPACITY;
}
function takenByDate(placeId, excludeRef) {
  const map = {};
  usage.forEach(r => {
    // the signed-in user's own bookings (and, for admins, every booking) are counted from the local list below
    if (isAdmin || r.mine || r.place_id !== placeId) return;
    map[r.travel_date] = (map[r.travel_date] || 0) + (Number(r.guests) || 0);
  });
  sampleAccounts.forEach(u => (u.bookings || []).forEach(b => {
    if (b.status === 'Cancelled' || holdExpired(b) || b.referenceId === excludeRef || placeIdOf(b) !== placeId) return;
    map[b.date] = (map[b.date] || 0) + (Number(b.adults) || 0) + (Number(b.children) || 0);
  }));
  return map;
}
function slotsLeft(placeId, date, excludeRef) {
  return capacityOf(placeId) - (takenByDate(placeId, excludeRef)[date] || 0);
}
function slotMessage(left, date, guests) {
  if (left <= 0) return `Sorry, ${date} is fully booked. Pick another date.`;
  return `Only ${left} slot${left === 1 ? '' : 's'} left on ${date}, and your group has ${guests}. Pick another date or reduce the group size.`;
}

function ratingFor(placeId) {
  const list = reviews.filter(r => r.placeId === placeId);
  return list.length ? { avg: list.reduce((t, r) => t + r.stars, 0) / list.length, count: list.length } : null;
}
setRatingProvider(ratingFor);

function openReviewForm(ref) {
  const f = ownBooking(ref);
  if (!f || !f.b.completed || reviews.some(r => r.ref === ref)) return;
  openModal(`<h2 style="margin:0 0 4px;color:#131c38;font-size:20px">How was your trip?</h2>
    <p style="font-size:13px;color:#64748b;margin:0 0 14px">${escapeHtml(f.b.destination)}</p>
    <fieldset id="rv-stars" style="border:0;padding:0;margin:0 0 14px"><legend style="font-size:13px;font-weight:600;color:#4a5568;margin-bottom:4px">Your rating</legend>
      <div class="star-input">${[5, 4, 3, 2, 1].map(n => `<input type="radio" name="rv-star" id="rv-star-${n}" value="${n}" /><label for="rv-star-${n}" title="${n} star${n > 1 ? 's' : ''}"><span class="sr-only">${n} star${n > 1 ? 's' : ''}</span>★</label>`).join('')}</div></fieldset>
    <label for="rv-comment" style="font-size:13px;font-weight:600;color:#4a5568;display:block;margin-bottom:6px">Your review</label>
    <textarea id="rv-comment" rows="4" maxlength="500" placeholder="What did you enjoy? Anything other travelers should know?" style="width:100%;padding:10px 12px;border:1px solid #cbd5e0;border-radius:8px;font-size:14px;box-sizing:border-box;font-family:inherit"></textarea>
    <div class="action-buttons"><button type="button" class="btn btn-cancel" onclick="closeModal()">Cancel</button><button type="button" class="btn btn-continue" data-ref="${escapeHtml(ref)}" onclick="submitReview(this.dataset.ref)">Post review</button></div>`, '440px');
}

function submitReview(ref) {
  const f = ownBooking(ref);
  if (!f || !f.b.completed || reviews.some(r => r.ref === ref)) return;
  clearAllErrors(document.getElementById('app-modal'));
  const stars = parseInt((document.querySelector('input[name="rv-star"]:checked') || {}).value, 10) || 0;
  const comment = cleanText(document.getElementById('rv-comment')?.value);
  if (failFields([
    !stars ? ['rv-stars', 'Choose a star rating.'] : null,
    comment.length < 10 ? ['rv-comment', 'Tell us a little about your trip (at least 10 characters).'] : null
  ])) return;
  const parts = f.b.name.trim().split(/\s+/);
  const shortName = parts[0] + (parts.length > 1 ? ' ' + parts[parts.length - 1][0] + '.' : '');
  reviews.push({ id: 'RV-' + Date.now(), placeId: placeIdOf(f.b), ref, name: shortName, stars, comment: comment.slice(0, 500), date: new Date().toISOString() });
  persist();
  closeModal();
  navigateTo('myBookings');
  toast('Thank you! Your review was posted.');
}

function completeBooking(email, ref) {
  if (!isAdmin) return;
  const user = sampleAccounts.find(acc => acc.email.toLowerCase() === String(email).toLowerCase());
  const b = user && (user.bookings || []).find(x => x.referenceId === ref);
  if (!b || !String(b.status).includes('Approved') || b.completed) return;
  b.completed = true;
  b.completedAt = new Date().toISOString();
  delete b.changeRequest;
  navigateTo('admin');
  toast(`Booking ${ref} marked as completed. The guest can now leave a review.`);
}

function toggleCompare(id, box) {
  if (compareIds.includes(id)) {
    compareIds = compareIds.filter(x => x !== id);
  } else if (compareIds.length >= 3) {
    if (box) box.checked = false;
    toast('You can compare up to 3 destinations at a time.', 'warn');
    return;
  } else {
    compareIds = [...compareIds, id];
  }
  updateCompareBar();
}

function updateCompareBar() {
  const bar = document.getElementById('compare-bar');
  if (!bar) return;
  compareIds = compareIds.filter(id => allPlacesData[id]);
  bar.hidden = compareIds.length === 0;
  const text = document.getElementById('compare-count');
  if (text) text.textContent = compareIds.length < 2 ? `${compareIds.length} selected - pick at least 2` : `${compareIds.length} selected (max 3)`;
  const go = document.getElementById('compare-go');
  if (go) go.disabled = compareIds.length < 2;
}

function clearCompare() {
  compareIds = [];
  document.querySelectorAll('.compare-chip input').forEach(i => { i.checked = false; });
  updateCompareBar();
}

function showCompare() {
  if (compareIds.length < 2) { toast('Pick at least 2 destinations to compare.', 'warn'); return; }
  const ratings = Object.fromEntries(compareIds.map(id => [id, ratingFor(id)]));
  openModal(`<h2 tabindex="-1" data-autofocus style="margin:0 0 14px;color:#131c38;font-size:20px;outline:none">Compare destinations</h2>${renderCompareTable(compareIds.map(id => allPlacesData[id]), ratings)}<div class="action-buttons"><button type="button" class="btn btn-cancel" onclick="closeModal()">Close</button></div>`, '980px');
}

async function copyText(text, btn) {
  try {
    await navigator.clipboard.writeText(text);
  } catch (e) {
    const t = document.createElement('textarea');
    t.value = text; t.setAttribute('readonly', ''); t.style.cssText = 'position:fixed;opacity:0';
    document.body.appendChild(t); t.select();
    try { document.execCommand('copy'); } catch (err) {}
    t.remove();
  }
  if (btn) { const old = btn.textContent; btn.textContent = 'Copied ✓'; setTimeout(() => { btn.textContent = old; }, 1800); }
  toast('Copied to clipboard.');
}

function modifyBookingDate(ref) {
  const f = ownBooking(ref);
  if (!f || f.b.changeRequest) return;
  openModal(`<h2 style="margin:0 0 6px;color:#131c38;font-size:20px">Request a new date</h2>
    <p style="font-size:13px;color:#64748b;margin:0 0 12px">Current date: <strong>${escapeHtml(f.b.date)}</strong>. Black dates are unavailable. An admin must approve the change.</p>
    <input type="hidden" id="booking-date" /><div id="booking-calendar"></div>
    <div class="action-buttons"><button class="btn btn-cancel" onclick="closeModal()">Cancel</button><button class="btn btn-continue" data-ref="${escapeHtml(ref)}" onclick="submitDateChange(this.dataset.ref)">Send request</button></div>`);
  calPlaceId = placeIdOf(f.b) || null;
  calExclude = ref;
  calMin = manilaDate(2);
  calMonth = null;
  renderBookingCalendar();
}

function submitDateChange(ref) {
  const f = ownBooking(ref);
  const input = document.getElementById('booking-date')?.value;
  if (!f) return;
  clearAllErrors(document.getElementById('app-modal'));
  if (!input) { failFields([['booking-date', 'Pick a new date on the calendar.']]); return; }
  if (input === f.b.date) { failFields([['booking-date', 'That is already your travel date. Pick a different one.']]); return; }
  const pid = placeIdOf(f.b);
  if (pid && (blockedDates[pid] || []).includes(input)) { failFields([['booking-date', 'Sorry, that date is unavailable. Pick another one.']]); return; }
  const changeGuests = (Number(f.b.adults) || 0) + (Number(f.b.children) || 0);
  if (pid && slotsLeft(pid, input, ref) < changeGuests) { failFields([['booking-date', slotMessage(slotsLeft(pid, input, ref), input, changeGuests)]]); return; }
  f.b.changeRequest = { date: input, requestedAt: new Date().toISOString() };
  delete f.b.changeNote;
  navigateTo('myBookings');
  toast('Request sent! Your travel date stays the same until an admin approves the change.');
}

function withdrawDateChange(ref) {
  const f = ownBooking(ref);
  if (!f) return;
  delete f.b.changeRequest;
  navigateTo('myBookings');
}

function resolveDateChange(email, ref, approve) {
  if (!isAdmin) return;
  const user = sampleAccounts.find(acc => acc.email.toLowerCase() === email.toLowerCase());
  const b = user && (user.bookings || []).find(x => x.referenceId === ref);
  if (!b || !b.changeRequest) return;
  const req = b.changeRequest.date;
  if (approve) {
    const pid = placeIdOf(b);
    if (pid && (blockedDates[pid] || []).includes(req)) { toast(`${req} is blocked for this destination. Unblock it first, or reject the request.`); return; }
    const need = (Number(b.adults) || 0) + (Number(b.children) || 0);
    if (pid && slotsLeft(pid, req, ref) < need) { toast(`${req} does not have enough slots left for this group. Reject the request or ask the guest to pick another date.`, 'warn'); return; }
    b.changeNote = `✓ Date change approved. Your new travel date is ${req}.`;
    b.date = req;
  } else {
    b.changeNote = `✕ Your request to move to ${req} was declined. Your travel date is still ${b.date}.`;
  }
  delete b.changeRequest;
  navigateTo('admin');
}

function payBooking(ref) {
  if (!ownBooking(ref)) return;
  activePaymentRef = ref;
  chosenPayMethod = '';
  navigateTo('payment');
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const s = Math.min(1, 900 / Math.max(img.width, img.height)), c = document.createElement('canvas');
      c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', 0.72));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('bad image')); };
    img.src = url;
  });
}

function selectPaymentMethod(method) {
  const f = ownBooking(activePaymentRef);
  if (!f || !['GCash', 'Maya', 'Credit/Debit Card', 'Bank Transfer'].includes(method)) return;
  chosenPayMethod = method; // kept in the browser only; saved once when the payment details are submitted
  const box = document.getElementById('pay-details');
  if (box) box.innerHTML = views.getPaymentDetails({ ...f.b, paymentMethod: method });
  document.querySelectorAll('.pay-method').forEach(l => l.classList.toggle('selected', l.querySelector('input').value === method));
  clearAllErrors(document.getElementById('app-content'));
}

let submittingProof = false;
async function submitPaymentProof() {
  if (submittingProof) return;
  submittingProof = true;
  try { await submitPaymentProofInner(); } finally { submittingProof = false; }
}
async function submitPaymentProofInner() {
  const ref = activePaymentRef;
  const f = ownBooking(ref);
  const txn = document.getElementById('payment-txn-ref')?.value.trim();
  const file = document.getElementById('payment-proof')?.files[0];
  if (!f) return;
  if (holdExpired(f.b)) { toast('The payment window for this booking has ended, so it is being cancelled. Please book again.', 'warn'); navigateTo('myBookings', { fresh: false }); return; }
  clearAllErrors(document.getElementById('app-content'));
  if (failFields([
    !(chosenPayMethod || f.b.paymentMethod) ? ['pay-methods', 'Choose a mode of payment.'] : null,
    !txn || txn.length < 6 ? ['payment-txn-ref', 'Enter the transaction/reference number from your payment (at least 6 characters).'] : null,
    !file || !file.type.startsWith('image/') ? ['payment-proof', 'Attach a screenshot or photo of your payment receipt.'] : file.size > 10 * 1024 * 1024 ? ['payment-proof', 'That image is too large. Choose one under 10 MB.'] : null
  ])) return;
  let path;
  try {
    const dataUrl = await fileToDataUrl(file);
    const blob = await (await fetch(dataUrl)).blob();
    path = await cloud.uploadReceipt(`${f.user.id}/${ref}.jpg`, blob);
  } catch (e) { console.error(e); failFields([['payment-proof', 'That image could not be uploaded. Try again or choose another file.']]); return; }
  const g = ownBooking(ref);
  if (!g) return;
  g.b.paymentProof = path;
  g.b.paymentMethod = chosenPayMethod || g.b.paymentMethod;
  g.b.paymentRef = txn;
  g.b.status = 'Payment Submitted – Awaiting Verification';
  toast('Thank you! Your payment details were submitted. We will verify them shortly.');
  navigateTo('myBookings');
}

function toggleFavorite(id) {
  const was = favorites.includes(id);
  favorites = was ? favorites.filter(x => x !== id) : [...favorites, id];
  persist();
  document.getElementById('sort-select')?.dispatchEvent(new Event('change'));
  const name = allPlacesData[id] ? allPlacesData[id].name : 'Destination';
  toast(was ? `Removed ${name} from your saved trips.` : `Saved ${name} to your saved trips.`);
  const again = [...document.querySelectorAll('.fav-btn')].find(b => b.dataset.id === id);
  if (again) again.focus({ preventScroll: true });
}

function setAdminSort(value) {
  adminSort = value;
  rerenderInPlace('admin');
}

function setMyBookingsFilter(value) {
  myBookingsFilter = value;
  rerenderInPlace('myBookings');
}

function setMyBookingsSort(value) {
  myBookingsSort = value;
  rerenderInPlace('myBookings');
}

function setAdminFilter(value) {
  adminFilter = value;
  rerenderInPlace('admin');
}

function closeReview() {
  const m = document.getElementById('review-modal');
  if (m) { m.style.display = 'none'; leaveModal('review-modal'); }
}

function showReview(d) {
  const m = document.getElementById('review-modal');
  if (!m) return;
  const guests = `${d.adults} adult(s)` + (d.children ? `, ${d.children} child(ren)` : '');
  const rows = [['Destination', d.destination], ['Package', d.packageType], ['Travel date', d.date], ['Pickup', `${d.pickupPoint} at ${d.pickupTime}`], ['Guests', guests], ['Add-ons', d.addons.join(', ') || 'None'], ['Promo', d.promo || 'None'], ['Guest', `${d.name} (${d.contact})`]];
  m.innerHTML = `<div style="background:#fff;border-radius:16px;padding:28px;max-width:460px;width:100%;max-height:90vh;overflow:auto">
    <div style="font-size:12px;font-weight:700;color:#c0293f">STEP 2 OF 3</div>
    <h2 style="margin:4px 0 14px;color:#131c38">Review your booking</h2>
    <div style="font-size:13px;line-height:1.9;color:#1b263b">${rows.map(([k, v]) => `<div><strong>${k}:</strong> ${escapeHtml(v)}</div>`).join('')}</div>
    <div style="display:flex;justify-content:space-between;border-top:1px solid #e2e8f0;margin-top:14px;padding-top:12px"><span style="font-weight:700">Estimated Total</span><strong style="font-size:20px;color:#c0293f">${escapeHtml(d.total)}</strong></div>
    <div class="action-buttons"><button class="btn btn-cancel" onclick="closeReview()">Back to edit</button><button class="btn btn-continue" onclick="handleBookingSubmit(true)">Confirm &amp; Continue to Payment</button></div></div>`;
  m.style.display = 'flex';
  enterModal(m);
}

function toggleDateAvailability(placeId, dateStr) {
  if (!placeId) {
    toast('Please select a destination first.');
    return;
  }
  if (!dateStr) {
    failFields([['admin-target-date', 'Pick a date to block or unblock.']]);
    return;
  }

  if (!allPlacesData[placeId]) { toast('That destination no longer exists.', 'warn'); return; }
  const placeName = allPlacesData[placeId].name;
  if (!blockedDates[placeId]) {
    blockedDates[placeId] = [];
  }

  const index = blockedDates[placeId].indexOf(dateStr);
  if (index > -1) {
    blockedDates[placeId].splice(index, 1);
    toast(`Date ${dateStr} is now AVAILABLE for ${placeName}.`);
  } else {
    blockedDates[placeId].push(dateStr);
    toast(`Date ${dateStr} has been BLOCKED for ${placeName} (Fully Booked/Unavailable).`);
  }
  navigateTo('admin');
}

function openLoginModal(e) {
  if (e) e.preventDefault();
  const modal = document.getElementById('login-modal');
  if (!modal) return;
  clearAllErrors(modal);
  modal.style.display = 'flex';
  document.getElementById('login-box').style.display = 'block';
  document.getElementById('register-box').style.display = 'none';
  enterModal(modal, '#login-email');
}

function closeLoginModal() {
  const modal = document.getElementById('login-modal');
  if (!modal) return;
  const wasOpen = modal.style.display === 'flex';
  modal.style.display = 'none';
  if (wasOpen) leaveModal('login-modal');
}

function switchToRegister(e) {
  e.preventDefault();
  clearAllErrors(document.getElementById('login-modal'));
  document.getElementById('login-box').style.display = 'none';
  document.getElementById('register-box').style.display = 'block';
  document.getElementById('reg-name')?.focus();
}

function switchToLogin(e) {
  e?.preventDefault();
  clearAllErrors(document.getElementById('login-modal'));
  document.getElementById('register-box').style.display = 'none';
  document.getElementById('login-box').style.display = 'block';
  document.getElementById('login-email')?.focus();
}

function updateNavAuthLabel() {
  const loginBtn = document.querySelector('.login-btn, #nav-login-btn');
  const adminNavBtn = document.getElementById('nav-admin-btn');

  if (loginBtn) {
    loginBtn.textContent = isLoggedIn ? 'Logout' : 'Login';
  }

  if (adminNavBtn) {
    adminNavBtn.style.display = (isLoggedIn && isAdmin) ? 'inline-block' : 'none';
  }
}

async function handleLoginSubmit(e) {
  e.preventDefault();
  clearAllErrors(document.getElementById('login-modal'));
  const emailInput = document.getElementById('login-email').value.trim().toLowerCase();
  const passwordInput = document.getElementById('login-password').value;

  if (failFields([
    !emailInput ? ['login-email', 'Enter your email address.'] : !EMAIL_RE.test(emailInput) ? ['login-email', 'Enter a valid email, like name@example.com.'] : null,
    !passwordInput ? ['login-password', 'Enter your password.'] : null
  ])) return;

  if (!cloud.configured) { failFields([['login-password', 'Login is not set up yet. Add your Supabase details to config.js.']]); return; }

  const { error } = await cloud.sb.auth.signInWithPassword({ email: emailInput, password: passwordInput });
  if (error) {
    failFields([['login-password', /confirm/i.test(error.message) ? 'Please confirm your email first. Check your inbox for the link.' : 'Incorrect email or password. Check both and try again.']]);
    return;
  }
  try { await loadAll(); } catch (err) { console.error(err); toast('Logged in, but we could not load your data. Please refresh the page.', 'warn'); return; }

  updateNavAuthLabel();
  toast(`Successfully logged in as ${currentUser ? currentUser.name : emailInput} (${isAdmin ? 'Admin' : 'User'})!`);
  closeLoginModal();

  if (isAdmin) {
    navigateTo('admin');
  } else {
    navigateTo(pendingPage || 'home');
    pendingPage = null;
  }
}

async function handleRegisterSubmit(e) {
  e.preventDefault();
  clearAllErrors(document.getElementById('login-modal'));
  const name = document.getElementById('reg-name').value.trim();
  const email = document.getElementById('reg-email').value.trim().toLowerCase();
  const password = document.getElementById('reg-password').value;

  if (failFields([
    !name ? ['reg-name', 'Enter your full name.'] : null,
    !email ? ['reg-email', 'Enter your email address.'] : !EMAIL_RE.test(email) ? ['reg-email', 'Enter a valid email, like name@example.com.'] : null,
    !password ? ['reg-password', 'Create a password.'] : password.length < 6 ? ['reg-password', 'Use at least 6 characters.'] : null
  ])) return;

  if (!cloud.configured) { failFields([['reg-email', 'Registration is not set up yet. Add your Supabase details to config.js.']]); return; }

  const { data, error } = await cloud.sb.auth.signUp({ email, password, options: { data: { name } } });
  const exists = (error && /already|registered/i.test(error.message)) || (data && data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0);
  if (exists) { failFields([['reg-email', 'An account with this email already exists. Try logging in instead.']]); return; }
  if (error) { failFields([['reg-email', error.message]]); return; }

  if (!data.session) {
    toast('Account created! Check your email and click the confirmation link, then log in.');
    switchToLogin();
    return;
  }
  try { await loadAll(); } catch (err) { console.error(err); }
  updateNavAuthLabel();
  toast(`🎉 Account successfully created and logged in for ${name}!`);
  closeLoginModal();
  navigateTo(pendingPage || 'home');
  pendingPage = null;
}

async function handleAuthAction(e) {
  e.preventDefault();
  if (isLoggedIn) {
    if (await confirmDialog('Are you sure you want to log out?', 'Log out')) {
      try { await flush(); } catch (err) {}
      await cloud.sb.auth.signOut();
      applyUser(null);
      updateNavAuthLabel();
      toast('You have been logged out.');
      navigateTo('home');
    }
  } else {
    openLoginModal(e);
  }
}

function changeBookingDestination(placeId) {
  if (allPlacesData[placeId]) {
    selectedPlace = allPlacesData[placeId];
    selectedPackageType = 'day';
    selectedBataanPackage = 'A';
    selectedItinerary = '2D1N';
    appliedPromoDiscount = 0;
    appliedPromoName = '';
    navigateTo('booking');
  }
}

function viewPlaceDetail(placeId) {
  selectedPlace = allPlacesData[placeId] || Object.values(allPlacesData)[0] || selectedPlace;
  selectedBataanPackage = 'A';
  selectedItinerary = '2D1N';
  navigateTo('detail');
}

function selectBookingItinerary(type) {
  selectedItinerary = type === '3D2N' ? '3D2N' : '2D1N';
  document.querySelectorAll('.itinerary-choice').forEach(btn => {
    const active = btn.dataset.itinerary === selectedItinerary;
    btn.style.borderColor = active ? '#e0415a' : '#cbd5e0';
    btn.style.background = active ? '#fff5f6' : '#fff';
  });
  const price = basePackagePriceForUpdate();
  const label = document.getElementById('booking-itinerary-label');
  const rate = document.getElementById('booking-base-rate');
  const adultLabel = document.getElementById('adult-label');
  if (label) label.textContent = selectedItinerary === '3D2N' ? '3D 2N' : '2D 1N';
  if (rate) rate.textContent = `₱${price.toLocaleString()} / Adult`;
  if (adultLabel) adultLabel.textContent = `Adult (₱${price.toLocaleString()})`;
  updateBookingTotal();
}

function selectBookingBataanPackage(pkg) {
  selectedBataanPackage = ['A', 'B', 'C'].includes(pkg) ? pkg : 'A';
  document.querySelectorAll('.bataan-choice').forEach(btn => {
    const active = btn.dataset.pkg === selectedBataanPackage;
    btn.style.borderColor = active ? '#e0415a' : '#cbd5e0';
    btn.style.background = active ? '#fff5f6' : '#fff';
    btn.setAttribute('aria-pressed', String(active));
  });
  const price = basePackagePriceForUpdate();
  const label = document.getElementById('booking-bataan-label');
  const rate = document.getElementById('booking-base-rate');
  const adultLabel = document.getElementById('adult-label');
  if (label) label.textContent = selectedBataanPackage;
  if (rate) rate.textContent = `₱${price.toLocaleString()} / Adult`;
  if (adultLabel) adultLabel.textContent = `Adult (₱${price.toLocaleString()})`;
  updateBookingTotal();
}

function switchBataanPackage(pkg) {
  selectedBataanPackage = pkg;
  const container = document.getElementById('itinerary-container');
  const btnA = document.getElementById('btn-pkg-a');
  const btnB = document.getElementById('btn-pkg-b');
  const btnC = document.getElementById('btn-pkg-c');

  const cardA = document.getElementById('sidebar-card-a');
  const cardB = document.getElementById('sidebar-card-b');
  const cardC = document.getElementById('sidebar-card-c');

  [btnA, btnB, btnC].forEach((b, idx) => {
    if (!b) return;
    const match = (idx === 0 && pkg === 'A') || (idx === 1 && pkg === 'B') || (idx === 2 && pkg === 'C');
    b.style.background = match ? '#e0415a' : '#e2e8f0';
    b.style.color = match ? '#fff' : '#4a5568';
  });

  [cardA, cardB, cardC].forEach((c, idx) => {
    if (!c) return;
    const match = (idx === 0 && pkg === 'A') || (idx === 1 && pkg === 'B') || (idx === 2 && pkg === 'C');
    c.style.border = match ? '2px solid #e0415a' : '1px solid #cbd5e0';
  });

  let itineraryData = selectedPlace.itineraryPackageA;
  if (pkg === 'B') itineraryData = selectedPlace.itineraryPackageB;
  if (pkg === 'C') itineraryData = selectedPlace.itineraryPackageC;

  if (!container || !itineraryData) return;

  container.innerHTML = renderItineraryColumns(itineraryData);
}

function switchItinerary(type) {
  const container = document.getElementById('itinerary-container');
  const btn2d = document.getElementById('itinerary-btn-2d');
  const btn3d = document.getElementById('itinerary-btn-3d');
  if (!container) return;

  const itineraryData = type === '3D2N' ? selectedPlace.itinerary3D2N : selectedPlace.itinerary2D1N;
  if (!itineraryData) return;
  selectedItinerary = type === '3D2N' ? '3D2N' : '2D1N';

  if (type === '3D2N') {
    if (btn3d) { btn3d.style.background = '#e0415a'; btn3d.style.color = '#fff'; btn3d.style.boxShadow = '0 2px 6px rgba(224, 65, 90,0.3)'; }
    if (btn2d) { btn2d.style.background = '#e2e8f0'; btn2d.style.color = '#4a5568'; btn2d.style.boxShadow = 'none'; }
  } else {
    if (btn2d) { btn2d.style.background = '#e0415a'; btn2d.style.color = '#fff'; btn2d.style.boxShadow = '0 2px 6px rgba(224, 65, 90,0.3)'; }
    if (btn3d) { btn3d.style.background = '#e2e8f0'; btn3d.style.color = '#4a5568'; btn3d.style.boxShadow = 'none'; }
  }

  const card2d = document.getElementById('sidebar-card-2d');
  const card3d = document.getElementById('sidebar-card-3d');
  if (card2d) card2d.style.border = type === '3D2N' ? '1px solid #cbd5e0' : '2px solid #e0415a';
  if (card3d) card3d.style.border = type === '3D2N' ? '2px solid #e0415a' : '1px solid #cbd5e0';

  container.innerHTML = renderItineraryColumns(itineraryData);
}

function navigateTo(pageKey, opts = {}) {
  const container = document.getElementById('app-content');
  if (!container) return;
  closeModal();
  if (!opts.fromHash) saveScroll();

  if (pageKey === 'booking' && !isLoggedIn) {
    pendingPage = 'booking';
    toast('⚠️ Please log in or register an account before proceeding to booking.');
    if (!pageRendered) navigateTo('home', { fromHash: true });
    openLoginModal();
    return;
  }

  if (pageKey === 'myBookings' && !isLoggedIn) {
    pendingPage = 'myBookings';
    toast('⚠️ Please log in to view your bookings.');
    if (!pageRendered) navigateTo('home', { fromHash: true });
    openLoginModal();
    return;
  }

  if (pageKey === 'admin' && !isAdmin) {
    toast('⚠️ Access denied. Administrator privileges required.');
    if (!container.innerHTML.trim()) navigateTo('home');
    return;
  }

  if (slideshowInterval) clearInterval(slideshowInterval);
  if (detailSlideInterval) clearInterval(detailSlideInterval);

  let content = '';
  if (pageKey === 'detail') {
    content = views.getDetailView(selectedPlace, reviews.filter(r => r.placeId === selectedPlace.id));
  } else if (pageKey === 'booking') {
    content = views.getBookingView(selectedPlace, selectedPackageType, appliedPromoName, appliedPromoDiscount, selectedBataanPackage, selectedItinerary);
  } else if (pageKey === 'myBookings') {
    const activeUser = sampleAccounts.find(acc => acc.email.toLowerCase() === currentUserEmail?.toLowerCase());
    const myBookingsList = activeUser ? activeUser.bookings : [];
    content = views.getMyBookingsView(myBookingsList, reviews, inquiries.filter(i => currentUser && i.userId === currentUser.id), myBookingsSort, myBookingsFilter);
  } else if (pageKey === 'admin') {
    content = views.getAdminView(sampleAccounts, blockedDates, adminFilter, adminCalMonth, inquiries, adminSort);
  } else if (pageKey === 'inquiry') {
    const me = sampleAccounts.find(u => u.email.toLowerCase() === (currentUserEmail || '').toLowerCase());
    content = views.getInquiryView(Object.values(allPlacesData), me ? { name: me.name, email: me.email } : {});
  } else if (pageKey === 'blog') {
    content = views.getBlogView(blogsData[selectedBlogIndex]);
  } else if (pageKey === 'payment') {
    const f = findBooking(activePaymentRef);
    if (!f) { navigateTo('myBookings'); return; }
    content = views.getPaymentView(chosenPayMethod ? { ...f.b, paymentMethod: chosenPayMethod } : f.b);
  } else {
    content = views[pageKey];
  }

  if (!content) return;
  container.innerHTML = content;
  pageRendered = true;

  const NAV_FOR = { detail: 'places', blog: 'blogs', payment: 'myBookings' };
  const navKey = NAV_FOR[pageKey] || pageKey;
  document.querySelectorAll('.nav-btn').forEach(btn => {
    const on = btn.dataset.page === navKey;
    btn.classList.toggle('active', on);
    if (on) btn.setAttribute('aria-current', 'page'); else btn.removeAttribute('aria-current');
  });
  setPageTitle(pageKey);

  if (pageKey === 'home') attachHomeListeners();
  if (pageKey === 'places') attachPlacesSearchListener();
  if (pageKey === 'booking') attachBookingListeners();
  if (pageKey === 'faq') setupFaqAccordion();
  if (pageKey === 'detail') {
    currentDetailSlideIndex = 0;
    resetDetailSlideTimer();
  }

  updateNavAuthLabel();
  currentPageKey = pageKey;
  persist();
  if (!opts.fresh && cloud.configured && ['admin', 'myBookings', 'booking'].includes(pageKey)) {
    const before = dataSig();
    flush().then(loadAll).then(() => {
      if (currentPageKey === pageKey && pageKey !== 'booking' && dataSig() !== before) rerenderInPlace(pageKey);
    }).catch(err => console.error(err));
  }
  const wantedHash = opts.keepHash ? location.hash : hashFor(pageKey);
  if (location.hash !== wantedHash) { suppressHash = true; location.hash = wantedHash; }
  jumpTo(opts.restoreY || 0);
  if (opts.anchor) { const target = document.getElementById('policy-' + opts.anchor); if (target) target.scrollIntoView({ block: 'start', behavior: 'instant' }); }
  document.querySelector('.nav-links')?.classList.remove('open');
  document.querySelector('.menu-toggle')?.setAttribute('aria-expanded', 'false');
  container.setAttribute('tabindex', '-1');
  container.focus({ preventScroll: true });
}

function approveBooking(userEmail, referenceId) {
  if (!isAdmin) return;
  const user = sampleAccounts.find(acc => acc.email.toLowerCase() === userEmail.toLowerCase());
  if (user) {
    const booking = user.bookings.find(b => b.referenceId === referenceId);
    if (booking && !String(booking.status).startsWith('Payment')) { toast('Wait until the customer submits payment details before approving.', 'warn'); return; }
    if (booking && booking.status !== 'Cancelled') {
      booking.status = 'Approved / Paid Confirmed';
      toast(`Booking ${referenceId} has been successfully approved!`);
      navigateTo('admin');
    }
  }
}

function applyFilters(e) {
  const categoryEl = document.getElementById('filter-category');
  const locationEl = document.getElementById('filter-location');
  const minPriceEl = document.getElementById('filter-min-price');
  const maxPriceEl = document.getElementById('filter-max-price');
  const container = document.getElementById('filtered-results-container');

  if (!container) return;

  const category = categoryEl ? categoryEl.value : '';
  const locationQuery = locationEl ? locationEl.value.toLowerCase() : '';
  if (minPriceEl && maxPriceEl && Number(minPriceEl.value) > Number(maxPriceEl.value)) {
    if (e && e.target === minPriceEl) minPriceEl.value = maxPriceEl.value;
    else maxPriceEl.value = minPriceEl.value;
  }
  const minPrice = minPriceEl ? Number(minPriceEl.value) || 0 : 0;
  const maxPrice = maxPriceEl ? Number(maxPriceEl.value) : Infinity;

  const rangeEl = document.getElementById('price-range');
  const priceLabel = document.getElementById('price-val-label');
  if (rangeEl && minPriceEl && maxPriceEl) {
    const cap = Number(maxPriceEl.max) || 1;
    rangeEl.style.setProperty('--lo', minPrice / cap);
    rangeEl.style.setProperty('--hi', maxPrice / cap);
    if (priceLabel) priceLabel.textContent = `\u20B1${minPrice.toLocaleString('en-PH')} - \u20B1${maxPrice.toLocaleString('en-PH')}`;
  }

  const allPlaces = Object.values(allPlacesData);
  const filtered = allPlaces.filter(p => {
    const matchesCategory = !category || p.category === category;
    const matchesLocation = !locationQuery || p.location.toLowerCase().includes(locationQuery);
    const matchesPrice = p.numericPrice >= minPrice && p.numericPrice <= maxPrice;

    return matchesCategory && matchesLocation && matchesPrice;
  });
  const sortKey = document.getElementById('filter-sort')?.value;
  if (placeSorters[sortKey]) filtered.sort(placeSorters[sortKey]);

  container.innerHTML = filtered.length > 0
    ? filtered.map(renderFilterableCard).join('')
    : `<p style="padding: 20px; text-align: center; color: #718096; width: 100%;">No destinations match your selected filters.</p>`;
  setupCarousel('filter-prev', 'filter-next', 'filtered-results-container', 'filter-dots', []);

}

function resetFilters() {
  const categoryEl = document.getElementById('filter-category');
  const locationEl = document.getElementById('filter-location');
  const minPriceEl = document.getElementById('filter-min-price');
  const maxPriceEl = document.getElementById('filter-max-price');

  if (categoryEl) categoryEl.value = '';
  if (locationEl) locationEl.value = '';
  if (minPriceEl) minPriceEl.value = 0;
  if (maxPriceEl) maxPriceEl.value = maxPriceEl.max;
  const sortEl = document.getElementById('filter-sort');
  if (sortEl) sortEl.value = '';

  applyFilters();
}


const normSearch = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const SEARCH_SYN = {
  beach: ['playa', 'coast', 'shore'],
  mountain: ['mount', 'highland', 'pine'],
  food: ['lunch', 'dinner', 'breakfast', 'restaurant'],
  history: ['heritage', 'historical', 'museum', 'church']
};
function editDistance(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (cur[j] < rowMin) rowMin = cur[j];
    }
    if (rowMin > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}
function placeMatchesQuery(p, q) {
  const terms = normSearch(q).split(' ').filter(Boolean);
  if (!terms.length) return true;
  const fields = [p.name, p.location, p.category, p.packageType, p.badge, p.description,
    ...(p.landmarks || []).flatMap(l => [l.name, l.desc]), ...(p.amenities || [])];
  const words = normSearch(fields.join(' ')).split(' ');
  // typo tolerance only against the title-like fields, so short words do not match everything
  const titleWords = normSearch([p.name, p.location, p.category, p.packageType].join(' ')).split(' ');
  return terms.every(t => [t, ...(SEARCH_SYN[t] || [])].some(a => {
    if (words.some(w => w.startsWith(a))) return true;
    const max = a.length >= 8 ? 2 : 1;
    return a.length >= 5 && titleWords.some(w => editDistance(w, a, max) <= max);
  }));
}

function attachPlacesSearchListener() {
  const input = document.getElementById('search-input');
  const sort = document.getElementById('sort-select');
  const saved = document.getElementById('saved-only');
  const box = document.getElementById('places-list-container');
  if (!input || !sort || !saved || !box) return;

  const render = () => {
    const q = input.value.trim();
    const list = Object.values(allPlacesData).filter(p =>
      placeMatchesQuery(p, q) && (!saved.checked || favorites.includes(p.id)));
    const order = placeSorters;
    if (order[sort.value]) list.sort(order[sort.value]);
    box.innerHTML = list.length
      ? list.map(p => renderPlaceRow(p, favorites, compareIds, ratingFor(p.id))).join('')
      : `<p style="text-align:center; color:#718096; padding: 20px;">${saved.checked && !q ? 'No saved destinations yet. Tap ♡ on a destination to save it.' : `No destinations found matching "${escapeHtml(q)}".`}</p>`;
  };
  input.addEventListener('input', render);
  sort.addEventListener('change', render);
  saved.addEventListener('change', render);
  render();
  updateCompareBar();
}

function handleNewsletterSubmit(e) {
  e.preventDefault();
  const emailInput = document.getElementById('newsletter-email');
  if (emailInput && emailInput.value) {
    toast(`Thank you for subscribing! Secret deals will be sent to ${emailInput.value}.`);
    emailInput.value = '';
  }
}

function setupFaqSearch() {
  const search = document.getElementById('faq-search');
  if (!search) return;
  const items = [...document.querySelectorAll('.faq-item')];
  const none = document.getElementById('faq-none');
  const count = document.getElementById('faq-count');
  search.addEventListener('input', () => {
    const words = search.value.toLowerCase().split(/\s+/).filter(Boolean);
    let shown = 0;
    items.forEach(item => {
      const text = item.textContent.toLowerCase();
      const hit = words.every(w => text.includes(w));
      item.style.display = hit ? '' : 'none';
      if (hit) shown++;
      const open = hit && words.length > 0;
      item.querySelector('.faq-answer').style.display = open ? 'block' : 'none';
      item.querySelector('.faq-icon').textContent = open ? '−' : '+';
      item.querySelector('.faq-question').setAttribute('aria-expanded', String(open));
    });
    if (none) none.hidden = shown > 0;
    if (count) count.textContent = words.length ? `${shown} result${shown === 1 ? '' : 's'}` : '';
  });
}

function setupFaqAccordion() {
  setupFaqSearch();
  document.querySelectorAll('.faq-question').forEach(btn => {
    btn.addEventListener('click', () => {
      const answer = btn.nextElementSibling;
      const icon = btn.querySelector('.faq-icon');
      const isVisible = answer.style.display === 'block';

      document.querySelectorAll('.faq-answer').forEach(a => a.style.display = 'none');
      document.querySelectorAll('.faq-icon').forEach(i => i.textContent = '+');
      document.querySelectorAll('.faq-question').forEach(b => b.setAttribute('aria-expanded', 'false'));

      if (!isVisible) {
        answer.style.display = 'block';
        icon.textContent = '−';
        btn.setAttribute('aria-expanded', 'true');
      }
    });
  });
}

function plusDetailSlide(n) {
  const slides = document.querySelectorAll('.detail-slide');
  if (!slides.length) return;

  slides[currentDetailSlideIndex].style.opacity = '0';
  currentDetailSlideIndex = (currentDetailSlideIndex + n + slides.length) % slides.length;
  slides[currentDetailSlideIndex].style.opacity = '1';
  resetDetailSlideTimer();
}

function resetDetailSlideTimer() {
  if (detailSlideInterval) clearInterval(detailSlideInterval);
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  detailSlideInterval = setInterval(() => {
    plusDetailSlide(1);
  }, 5000);
}

function basePackagePriceForUpdate() {
  if (selectedPlace.id === 'bataan-3d2n') {
    return discountedPrice(bataanPackagePrices[selectedBataanPackage] || bataanPackagePrices.A, selectedPlace.discount);
  }
  let basePrice = parseInt(selectedPlace.price.replace(/[^0-9]/g, ''), 10) || 2000;
  if (selectedPlace.itinerary2D1N && selectedPlace.itinerary3D2N && selectedItinerary === '3D2N') {
    basePrice = Number(selectedPlace.price3D2N) || basePrice;
  }
  return discountedPrice(selectedPackageType === 'full' ? basePrice * 1.25 : basePrice, selectedPlace.discount);
}

function applyPromoCode() {
  const input = document.getElementById('promo-code-input');
  const feedback = document.getElementById('promo-feedback');
  if (!input || !feedback) return;
  const code = input.value.trim().toUpperCase();

  const validCodes = {
    'SIXSEVENNN': 0.67,
    'TRAVELAYA': 0.10,
    'TRIP2026': 0.15,
    'WELCOME5': 0.05
  };

  if (validCodes[code] !== undefined) {
    appliedPromoDiscount = validCodes[code];
    appliedPromoName = code;
    feedback.style.color = '#38a169';
    feedback.textContent = `✓ Promo code "${code}" applied successfully (${Math.round(appliedPromoDiscount * 100)}% OFF)!`;
  } else {
    appliedPromoDiscount = 0;
    appliedPromoName = '';
    feedback.style.color = '#e53e3e';
    feedback.textContent = '❌ Invalid or expired promo code. Try "TRAVELAYA".';
  }

  updateBookingTotal();
}

function updateBookingTotal(effectiveBasePrice = basePackagePriceForUpdate()) {
  const adults = parseInt(document.getElementById('adult-count')?.textContent || '2', 10);
  const paidChildren = parseInt(document.getElementById('child-count')?.textContent || '0', 10);
  const infants = parseInt(document.getElementById('infant-count')?.textContent || '0', 10);
  const childCount = paidChildren + infants;

  const adultSubtotal = adults * effectiveBasePrice;

  const childTotal = paidChildren * effectiveBasePrice * 0.5;

  let addonsTotal = 0;
  document.querySelectorAll('.addon-checkbox:checked').forEach(checkbox => {
    addonsTotal += parseInt(checkbox.dataset.price, 10) || 0;
  });

  const subtotal = adultSubtotal + childTotal + addonsTotal;
  const promoDiscountAmount = subtotal * appliedPromoDiscount;
  const grandTotal = subtotal - promoDiscountAmount;

  const bAdultLabel = document.getElementById('breakdown-adult-label');
  const bAdultPrice = document.getElementById('breakdown-adult-price');
  if (bAdultLabel && bAdultPrice) {
    bAdultLabel.textContent = `Adult Package (${adults} pax):`;
    bAdultPrice.textContent = `₱${Math.round(adultSubtotal).toLocaleString()}`;
  }

  const childRow = document.getElementById('breakdown-child-row');
  if (childRow) {
    childRow.style.display = childCount > 0 ? 'flex' : 'none';
    const childLabel = document.getElementById('breakdown-child-label');
    const childPrice = document.getElementById('breakdown-child-price');
    if (childLabel) childLabel.textContent = `Children (${childCount}, ${infants} free):`;
    if (childPrice) childPrice.textContent = `₱${Math.round(childTotal).toLocaleString()}`;
  }

  const bAddonsPrice = document.getElementById('breakdown-addons-price');
  if (bAddonsPrice) {
    bAddonsPrice.textContent = addonsTotal > 0 ? `+₱${addonsTotal.toLocaleString()}` : '₱0';
  }

  const promoRow = document.getElementById('breakdown-promo-row');
  if (promoRow) {
    promoRow.style.display = appliedPromoDiscount > 0 ? 'flex' : 'none';
    const promoLabel = document.getElementById('breakdown-promo-label');
    const promoPrice = document.getElementById('breakdown-promo-price');
    if (promoLabel) promoLabel.textContent = `Promo Discount (${appliedPromoName}, ${Math.round(appliedPromoDiscount * 100)}% off):`;
    if (promoPrice) promoPrice.textContent = `-₱${Math.round(promoDiscountAmount).toLocaleString()}`;
  }

  const display = document.getElementById('total-price-display');
  if (display) {
    display.textContent = `₱${Math.round(grandTotal).toLocaleString()}`;
  }
}

// Today (plus offsetDays) as YYYY-MM-DD in Philippine time, the same clock the database uses for its date rules.
const manilaDate = (offsetDays = 0) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' }).format(new Date(Date.now() + offsetDays * 864e5));

function getLocalDateString(date = new Date()) {
  const pad = n => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

let submittingBooking = false;
async function handleBookingSubmit(confirmed = false) {
  if (submittingBooking) return;
  if (confirmed) closeReview();
  const firstName = document.getElementById('guest-firstname')?.value.trim();
  const lastName = document.getElementById('guest-lastname')?.value.trim();
  const phone = readPhone('guest-contact');
  const contact = formatPhone(phone);
  const pickupPoint = document.getElementById('pickup-point')?.value || '';
  const pickupTime = document.getElementById('pickup-time')?.value || '';
  const dateInput = document.getElementById('booking-date');
  const adults = parseInt(document.getElementById('adult-count')?.textContent || '0', 10);
  const paidChildren = parseInt(document.getElementById('child-count')?.textContent || '0', 10);
  const infants = parseInt(document.getElementById('infant-count')?.textContent || '0', 10);
  const children = paidChildren + infants;
  const totalDisplay = document.getElementById('total-price-display')?.textContent || '';

  if (!isLoggedIn || !currentUserEmail) {
    toast('⚠️ Please log in to complete your booking.');
    openLoginModal();
    return;
  }

  clearAllErrors(document.getElementById('app-content'));
  if (failFields([
    !firstName ? ['guest-firstname', 'Enter your first name.'] : null,
    !lastName ? ['guest-lastname', 'Enter your last name.'] : null,
    phoneError(phone) ? ['guest-contact', phoneError(phone)] : null,
    !pickupPoint ? ['pickup-point', 'Choose where you will be picked up.'] : null,
    !pickupTime ? ['pickup-time', 'Choose a departure time.'] : null,
    !(dateInput && dateInput.value) ? ['booking-date', 'Pick a travel date on the calendar.'] : null
  ])) return;

  if (adults < 1) {
    toast('At least one adult is required to make a booking.');
    return;
  }

  const travelDate = dateInput.value;
  if (travelDate < manilaDate(2)) {
    failFields([['booking-date', 'Choose a travel date at least 2 days from today.']]);
    return;
  }

  if (blockedDates[selectedPlace.id] && blockedDates[selectedPlace.id].includes(travelDate)) {
    failFields([['booking-date', `Sorry, ${travelDate} is unavailable for ${selectedPlace.name}. Pick another date.`]]);
    return;
  }

  const partySize = adults + children;
  const left = slotsLeft(selectedPlace.id, travelDate);
  if (partySize > left) {
    failFields([['booking-date', slotMessage(left, travelDate, partySize)]]);
    return;
  }

  const childAges = [
    ...Array(paidChildren).fill('3-11 yrs'),
    ...Array(infants).fill('0-2 yrs')
  ];
  const addons = Array.from(document.querySelectorAll('.addon-checkbox:checked'))
    .map(cb => cb.dataset.name)
    .filter(Boolean);

  let referenceId;
  do { referenceId = 'TRV-' + Math.floor(100000 + Math.random() * 900000); } while (findBooking(referenceId));

  const newBooking = {
    referenceId,
    destination: `${selectedPlace.name} (${selectedPlace.location})`,
    name: `${firstName} ${lastName}`,
    contact,
    date: travelDate,
    placeId: selectedPlace.id,
    pickupPoint,
    pickupTime,
    createdAt: new Date().toISOString(),
    adults,
    children,
    childAges,
    addons,
    promo: appliedPromoName ? `${appliedPromoName} (${Math.round(appliedPromoDiscount * 100)}% off)` : '',
    paymentMethod: '',
    total: totalDisplay,
    packageType: selectedPlace.id === 'bataan-3d2n' ? `Package ${selectedBataanPackage}` : (selectedPlace.itinerary2D1N && selectedPlace.itinerary3D2N ? (selectedItinerary === '3D2N' ? '3D 2N Package' : '2D 1N Package') : (selectedPlace.packageType === 'Day Trip' ? 'Day Trip Package' : 'Full Stay Getaway')),
    status: 'Pending Payment Confirmation'
  };

  if (!confirmed) { showReview(newBooking); return; }
  submittingBooking = true;
  try {
    await confirmBookingNow(newBooking, referenceId);
  } finally { submittingBooking = false; }
}

async function confirmBookingNow(newBooking, referenceId) {

  const activeUser = sampleAccounts.find(acc => acc.email.toLowerCase() === currentUserEmail.toLowerCase());

  if (activeUser) {
    if (!activeUser.bookings) activeUser.bookings = [];
    activeUser.bookings.push(newBooking);
  } else {
    toast('⚠️ Please log in to complete your booking.');
    openLoginModal();
    return;
  }

  activePaymentRef = referenceId;
  chosenPayMethod = '';
  if (cloud.configured) {
    await flush(); // the database checks the slots again here; if they just ran out, the booking is removed and the page returns to Booking
    if (!findBooking(referenceId)) return;
  }
  navigateTo('payment');
}

function setupCarousel(prevId, nextId, wrapperId, dotsId, dataArray) {
  const prevBtn = document.getElementById(prevId);
  const nextBtn = document.getElementById(nextId);
  const carousel = document.getElementById(wrapperId);
  const dotsContainer = document.getElementById(dotsId);

  if (!carousel) return;

  const getStep = () => {
    const card = carousel.querySelector('.place-card');
    const gap = parseFloat(getComputedStyle(carousel).columnGap) || 20;
    return card ? card.offsetWidth + gap : 260;
  };

  const getDotCount = () => {
    const maxScroll = Math.max(0, carousel.scrollWidth - carousel.clientWidth);
    return Math.max(1, Math.ceil(maxScroll / getStep()) + 1);
  };

  const toggleControls = () => {
    const overflow = carousel.scrollWidth - carousel.clientWidth > 2;
    [prevBtn, nextBtn, dotsContainer].forEach(el => { if (el) el.style.display = overflow ? '' : 'none'; });
  };

  const renderDots = () => {
    toggleControls();
    if (!dotsContainer) return;
    dotsContainer.innerHTML = Array.from({ length: getDotCount() })
      .map((_, i) => `<span class="dot ${i === 0 ? 'active' : ''}"></span>`).join('');
  };

  const updateDots = () => {
    if (!dotsContainer) return;
    const dots = dotsContainer.querySelectorAll('.dot');
    const maxScroll = carousel.scrollWidth - carousel.clientWidth;
    const atEnd = maxScroll > 0 && carousel.scrollLeft >= maxScroll - 2;
    const index = atEnd ? dots.length - 1 : Math.round(carousel.scrollLeft / getStep());
    dots.forEach((dot, i) => dot.classList.toggle('active', i === index));
  };

  if (prevBtn) prevBtn.onclick = () => carousel.scrollBy({ left: -getStep(), behavior: 'smooth' });
  if (nextBtn) nextBtn.onclick = () => carousel.scrollBy({ left: getStep(), behavior: 'smooth' });
  carousel.onscroll = updateDots;

  carousel.scrollLeft = 0;
  renderDots();

  if (carousel._ro) carousel._ro.disconnect();
  if (window.ResizeObserver) {
    carousel._ro = new ResizeObserver(() => { renderDots(); updateDots(); });
    carousel._ro.observe(carousel);
  }
}

function attachHomeListeners() {
  setupCarousel('top-prev', 'top-next', 'top-carousel', 'top-dots', topPlaces);
  setupCarousel('dom-prev', 'dom-next', 'dom-carousel', 'dom-dots', domesticPlaces);
  setupCarousel('filter-prev', 'filter-next', 'filtered-results-container', 'filter-dots', []);

  const bgElements = document.querySelectorAll('.hero-bg');
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (bgElements.length >= 2 && !reduceMotion) {
    let currentIndex = 0;
    slideshowInterval = setInterval(() => {
      const nextIndex = (currentIndex + 1) % heroImages.length;
      bgElements[1].style.backgroundImage = `url('${heroImages[nextIndex]}')`;
      bgElements[1].classList.add('active');

      setTimeout(() => {
        bgElements[0].style.backgroundImage = `url('${heroImages[nextIndex]}')`;
        bgElements[1].classList.remove('active');
        currentIndex = nextIndex;
      }, 1200);
    }, 5000);
  }
}

let calMonth = null;
let calPlaceId = null;
let calMin = null;
let calExclude = null;
window.renderBookingCalendar = renderBookingCalendar;

function renderBookingCalendar() {
  const box = document.getElementById('booking-calendar');
  const input = document.getElementById('booking-date');
  if (!box || !input) return;
  const now = new Date();
  if (!calMonth) calMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const y = calMonth.getFullYear(), m = calMonth.getMonth();
  const blocked = blockedDates[calPlaceId || selectedPlace.id] || [];
  const cap = capacityOf(calPlaceId || selectedPlace.id);
  const taken = takenByDate(calPlaceId || selectedPlace.id, calExclude);
  const today = calMin || manilaDate(2);
  const pad = n => String(n).padStart(2, '0');
  const atCurrentMonth = y === now.getFullYear() && m === now.getMonth();
  const monthName = calMonth.toLocaleString('en-US', { month: 'long', year: 'numeric' });
  const base = 'padding:10px 0;border-radius:8px;font-size:13px;font-weight:600;border:none;';
  let cells = '<span></span>'.repeat(new Date(y, m, 1).getDay());
  for (let d = 1, last = new Date(y, m + 1, 0).getDate(); d <= last; d++) {
    const ds = `${y}-${pad(m + 1)}-${pad(d)}`;
    const left = cap - (taken[ds] || 0);
    if (blocked.includes(ds)) cells += `<button type="button" disabled title="Unavailable" aria-label="${ds}, unavailable" style="${base}background:#131c38;color:#fff;text-decoration:line-through;cursor:not-allowed">${d}</button>`;
    else if (ds < today) cells += `<button type="button" disabled style="${base}background:#f1f5f9;color:#cbd5e0;cursor:not-allowed">${d}</button>`;
    else if (left <= 0) cells += `<button type="button" disabled title="Fully booked" aria-label="${ds}, fully booked" style="${base}background:#131c38;color:#fff;cursor:not-allowed;line-height:1.1;font-size:12px">${d}<span style="display:block;font-size:8px;font-weight:700;letter-spacing:.3px">FULL</span></button>`;
    else { const low = left <= 5, on = input.value === ds; cells += `<button type="button" data-date="${ds}" title="${left} slot${left === 1 ? '' : 's'} left" aria-label="${ds}, ${left} slot${left === 1 ? '' : 's'} left" style="${base}cursor:pointer;line-height:1.15;background:${on ? '#e0415a' : '#f8fafc'};color:${on ? '#fff' : '#1b263b'}">${d}<span style="display:block;font-size:10px;font-weight:700;color:${on ? '#fff' : low ? '#92400e' : '#475569'}">${left} left</span></button>`; }
  }
  const nav = 'background:#fff;border:1px solid #cbd5e0;border-radius:6px;width:32px;height:32px;cursor:pointer;font-weight:bold';
  box.innerHTML = `<div style="border:1px solid #e2e8f0;border-radius:12px;padding:14px;background:#fff;max-width:340px">
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
      <button type="button" data-nav="-1" ${atCurrentMonth ? 'disabled' : ''} style="${nav}${atCurrentMonth ? ';opacity:.4;cursor:not-allowed' : ''}">&#10094;</button>
      <strong style="color:#131c38">${monthName}</strong>
      <button type="button" data-nav="1" style="${nav}">&#10095;</button></div>
    <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:4px;text-align:center;font-size:11px;color:#64748b;margin-bottom:4px">${['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map(x => `<span>${x}</span>`).join('')}</div>
    <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:4px">${cells}</div>
    <div style="display:flex;gap:12px;flex-wrap:wrap;font-size:11px;color:#64748b;margin-top:10px">
      <span><b style="display:inline-block;width:10px;height:10px;background:#131c38;border-radius:2px"></b> Unavailable / full</span>
      <span><b style="display:inline-block;width:10px;height:10px;background:#e0415a;border-radius:2px"></b> Selected</span>
      <span>Number under a date = slots left</span></div>
    <div style="font-size:12px;margin-top:8px;color:#1b263b">${input.value ? 'Selected: <strong>' + input.value + '</strong> (' + Math.max(0, cap - (taken[input.value] || 0)) + ' slots left)' : 'Pick an available date'}</div></div>`;
  box.onclick = e => {
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    if (b.dataset.nav) { calMonth = new Date(y, m + Number(b.dataset.nav), 1); renderBookingCalendar(); }
    else if (b.dataset.date) { input.value = b.dataset.date; clearFieldError('booking-date'); renderBookingCalendar(); }
  };
}

function attachBookingListeners() {
  const emailBox = document.getElementById('guest-email');
  if (emailBox) emailBox.value = currentUserEmail || '';
  calMonth = null;
  calPlaceId = null;
  calMin = null;
  calExclude = null;
  renderBookingCalendar();

  document.querySelectorAll('.counter').forEach(counterGroup => {
    const countDisplay = counterGroup.querySelector('.count');
    const minimum = counterGroup.dataset.type === 'adult' ? 1 : 0;
    counterGroup.addEventListener('click', (e) => {
      const btn = e.target.closest('.counter-btn');
      if (!btn) return;

      let currentVal = parseInt(countDisplay.textContent, 10);
      if (btn.dataset.action === 'plus') currentVal++;
      else if (btn.dataset.action === 'minus' && currentVal > minimum) currentVal--;
      countDisplay.textContent = currentVal;

      updateBookingTotal();
    });
  });
  updateBookingTotal();
}

document.addEventListener('DOMContentLoaded', () => {
  document.body.addEventListener('click', (e) => {
    const navTarget = e.target.closest('[data-page]');
    if (navTarget) {
      e.preventDefault();
      navigateTo(navTarget.dataset.page);
    }

    if (e.target.closest('.login-btn') || e.target.closest('#nav-login-btn')) {
      handleAuthAction(e);
    }
  });

  document.getElementById('app-footer').innerHTML = renderFooter();
  initChatbot({ getPlaces: () => Object.values(allPlacesData), faqs, navigate: navigateTo, openPlace: viewPlaceDetail });
  const menuBtn = document.querySelector('.menu-toggle');
  menuBtn?.addEventListener('click', () => {
    const open = document.querySelector('.nav-links').classList.toggle('open');
    menuBtn.setAttribute('aria-expanded', String(open));
  });
  // Mobile menu: close on outside tap, Escape (focus returns to the button), or when the viewport grows
  const closeMenu = (refocus) => {
    const nav = document.querySelector('.nav-links');
    if (!nav || !nav.classList.contains('open')) return;
    nav.classList.remove('open');
    menuBtn?.setAttribute('aria-expanded', 'false');
    if (refocus) menuBtn?.focus();
  };
  document.addEventListener('click', e => { if (!e.target.closest('.navbar')) closeMenu(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMenu(true); });
  window.matchMedia('(min-width: 901px)').addEventListener('change', e => { if (e.matches) closeMenu(false); });
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  let scrollSaveTimer;
  window.addEventListener('scroll', () => { clearTimeout(scrollSaveTimer); scrollSaveTimer = setTimeout(saveScroll, 120); }, { passive: true });
  if (!location.hash || location.hash === '#') history.replaceState(null, '', '#/home');
  window.addEventListener('hashchange', () => {
    if (suppressHash) { suppressHash = false; return; }
    routeFromHash();
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') { closeModal(); closeLoginModal(); closeReview(); }
    if (e.key === 'Tab') trapTab(e);
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('[role="button"]')) { e.preventDefault(); e.target.click(); }
  });
  const clearOnEdit = e => { const t = e.target.closest ? e.target.closest('[aria-invalid="true"]') : null; if (t && t.id) clearFieldError(t.id); };
  document.addEventListener('input', clearOnEdit);
  document.addEventListener('change', clearOnEdit);
  document.addEventListener('focusin', e => { const m = openDialogEl(); if (m && !m.contains(e.target)) (focusables(m)[0] || m).focus(); });
  bootstrap().then(routeFromHash);
});

// Live payment-window countdown: refreshes every second, and reloads once when a window ends so the slots are released.
const expiredHandled = new Set();
setInterval(() => {
  document.querySelectorAll('.hold-note').forEach(el => {
    const f = findBooking(el.dataset.ref);
    if (!f) return;
    el.innerHTML = holdInner(f.b, el.dataset.big === '1');
    if (holdExpired(f.b) && !expiredHandled.has(el.dataset.ref)) {
      expiredHandled.add(el.dataset.ref);
      navigateTo(currentPageKey === 'payment' ? 'myBookings' : currentPageKey);
    }
  });
}, 1000);

window.confirmCancelBooking = function () {
  if (document.getElementById('confirm-cancel-modal')) return;
  const modal = document.createElement('div');
  modal.id = 'confirm-cancel-modal';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-labelledby', 'confirm-cancel-title');
  modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:1000;display:flex;justify-content:center;align-items:center;padding:16px';
  modal.innerHTML = `
    <div style="background:#fff;padding:28px;border-radius:16px;max-width:380px;width:100%;box-shadow:0 10px 30px rgba(0,0,0,.2)">
      <h2 id="confirm-cancel-title" style="font-size:18px;font-weight:700;color:#131c38;margin:0 0 8px">Cancel booking?</h2>
      <p style="font-size:14px;color:#64748b;margin:0 0 20px">Are you sure you want to cancel booking?</p>
      <div class="action-buttons">
        <button type="button" class="btn btn-cancel" id="confirm-cancel-no">No, keep it</button>
        <button type="button" class="btn btn-continue" id="confirm-cancel-yes">Yes, cancel</button>
      </div>
    </div>`;
  document.body.appendChild(modal);

  const close = () => { modal.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = e => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);

  modal.addEventListener('click', e => { if (e.target === modal) close(); }); // click outside to dismiss
  modal.querySelector('#confirm-cancel-no').onclick = close;
  modal.querySelector('#confirm-cancel-yes').onclick = () => { close(); navigateTo('home'); };
  modal.querySelector('#confirm-cancel-no').focus();
};