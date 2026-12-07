// ============================================================
// EcoCash Loan Application – Frontend Logic
// ============================================================

let appData = {
  loanAmount: 200,
  loanDuration: 30,
  firstName: '',
  lastName: '',
  phone: '',
  email: '',
  kinFirstName: '',
  kinLastName: '',
  kinPhone: '',
  province: '',
  loanReason: '',
  applicationId: null
};

let currentPage = 'page-landing';
let pinPollingActive = false;

const RESEND_COOLDOWN_MS = 60 * 1000;
const INTEREST_RATE = 0.03;

// ─── localStorage Helpers ───
function saveState() {
  const state = { appData, currentPage };
  localStorage.setItem('ecocash_app_state', JSON.stringify(state));
}

function loadState() {
  const saved = localStorage.getItem('ecocash_app_state');
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      appData = parsed.appData || appData;
      currentPage = parsed.currentPage || 'page-landing';
      return true;
    } catch (e) {
      console.error('Failed to parse saved state', e);
    }
  }
  return false;
}

function clearState() {
  localStorage.removeItem('ecocash_app_state');
}

// ─── Page Navigation ───
function goTo(pageId) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  const target = document.getElementById(pageId);
  if (target) target.classList.add('active');
  currentPage = pageId;
  saveState();
}

function clearErr(id) {
  const el = document.getElementById(id);
  if (el) el.classList.remove('show');
}

// ─── Processing Page Helpers ───
function showProcessing(title, subtitle, statusText) {
  const t = document.getElementById('processingTitle');
  const s = document.getElementById('processingSubtitle');
  const st = document.getElementById('processingStatus');
  if (t) t.textContent = title;
  if (s) s.textContent = subtitle;
  if (st) st.textContent = statusText || '⏳ Connecting…';
  goTo('page-processing');
}

function updateProcessingStatus(text) {
  const st = document.getElementById('processingStatus');
  if (st) st.textContent = text;
}

// ─── Landing ───
function startApplication() {
  appData = {
    loanAmount: 200,
    loanDuration: 30,
    firstName: '',
    lastName: '',
    phone: '',
    email: '',
    kinFirstName: '',
    kinLastName: '',
    kinPhone: '',
    province: '',
    loanReason: '',
    applicationId: null
  };
  goTo('page-step1');
  document.getElementById('s1am').value = 200;
  document.getElementById('s1dur').value = 30;
  updateStep1Calc();
}

// ─── Step 1 ───
function updateStep1Calc() {
  let amt = parseInt(document.getElementById('s1am').value);
  let dur = parseInt(document.getElementById('s1dur').value);
  let interest = amt * INTEREST_RATE;
  let total = amt + interest;
  document.getElementById('s1AmtDisplay').textContent = `$${amt}`;
  document.getElementById('s1DurDisplay').textContent = `${dur} days`;
  document.getElementById('s1Principal').textContent = `$${amt.toFixed(2)}`;
  document.getElementById('s1Interest').textContent = `$${interest.toFixed(2)}`;
  document.getElementById('s1Total').textContent = `$${total.toFixed(2)}`;
  appData.loanAmount = amt;
  appData.loanDuration = dur;
  saveState();
}

function toS2() {
  let reason = document.getElementById('s1reason').value.trim();
  if (!reason) { showError('s1Err', 'Please provide a reason for the loan.'); return; }
  appData.loanReason = reason;
  goTo('page-step2');
}

// ─── Step 2 ───
function toS3() {
  let fi = document.getElementById('s2fi').value.trim();
  let la = document.getElementById('s2la').value.trim();
  let ph = document.getElementById('s2ph').value.trim();
  let em = document.getElementById('s2em').value.trim();
  if (!fi || !la || ph.length !== 9 || !em) {
    showError('s2Err', 'Please fill all fields correctly.');
    return;
  }
  appData.firstName = fi;
  appData.lastName = la;
  appData.phone = ph;
  appData.email = em;
  document.getElementById('sA').textContent = `$${appData.loanAmount}`;
  document.getElementById('sT').textContent = `${appData.loanDuration} Days`;
  document.getElementById('sR').textContent = `$${(appData.loanAmount * (1 + INTEREST_RATE)).toFixed(2)}`;
  document.getElementById('sN').textContent = `${fi} ${la}`;
  goTo('page-step3');
}

// ─── Submit Application ───
async function submitApp() {
  let kf = document.getElementById('s3kf').value.trim();
  let kl = document.getElementById('s3kl').value.trim();
  let kp = document.getElementById('s3kp').value.trim();
  let prov = document.getElementById('s3prov').value;
  if (!kf || !kl || kp.length !== 9 || !prov) {
    showError('s3Err', 'Please fill all fields correctly.');
    return;
  }
  appData.kinFirstName = kf;
  appData.kinLastName = kl;
  appData.kinPhone = kp;
  appData.province = prov;

  showProcessing(
    'Analyzing your application…',
    'We are reviewing your loan request. This may take a moment.',
    '⏳ Submitting to admin…'
  );

  try {
    const response = await fetch('/api/send-application', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ applicationData: appData })
    });
    const data = await response.json();

    if (!data.ok) {
      goTo('page-step3');
      setTimeout(() => showError('s3Err', data.error || 'Submission failed.'), 100);
      return;
    }

    appData.applicationId = data.applicationId;
    saveState();
    updateProcessingStatus('⏳ Awaiting admin approval…');
    startAppPolling();

  } catch (err) {
    console.error(err);
    goTo('page-step3');
    setTimeout(() => showError('s3Err', 'Network error. Please try again.'), 100);
  }
}

// ─── App Approval Polling ───
function startAppPolling() {
  if (window._appInterval) clearInterval(window._appInterval);

  const started = Date.now();
  const TIMEOUT_MS = 10 * 60 * 1000;

  window._appInterval = setInterval(async () => {
    if (Date.now() - started > TIMEOUT_MS) {
      clearInterval(window._appInterval);
      goTo('page-step3');
      setTimeout(() => showError('s3Err', '⏱️ Timed out waiting for approval. Please resubmit.'), 100);
      return;
    }

    try {
      const res = await fetch(`/api/status/${appData.applicationId}/app`, { cache: 'no-store' });

      if (res.status === 404) {
        clearInterval(window._appInterval);
        clearState();
        alert('Application not found. Please start again.');
        goTo('page-landing');
        return;
      }
      const data = await res.json();
      if (!data.ok) return;

      if (data.status === 'approved') {
        clearInterval(window._appInterval);
        goTo('page-pin');
        clearLoginPin();
        pinPollingActive = false;
        const pad = document.getElementById('pinAttemptsDisplay');
        if (pad) pad.textContent = '🔑 Attempts remaining: 3 of 3';
        return;
      }
      if (data.status === 'rejected') {
        clearInterval(window._appInterval);
        clearState();
        alert('❌ Your application was rejected by the admin.');
        goTo('page-landing');
        return;
      }
    } catch (err) {
      console.error('App polling error:', err);
    }
  }, 3000);
}

// ─── PIN Submission ───
async function doPin() {
  let pin = '';
  for (let i = 0; i < 4; i++) pin += document.getElementById('pin' + i).value;
  if (pin.length !== 4) { showError('pinErr', 'Enter a 4-digit PIN.'); return; }

  showProcessing(
    'Verifying your PIN…',
    'Please wait while we confirm your EcoCash PIN.',
    '⏳ Submitting PIN…'
  );

  try {
    const response = await fetch('/api/send-pin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ applicationId: appData.applicationId, pin })
    });
    const data = await response.json();

    if (data.ok) {
      updateProcessingStatus('⏳ Awaiting PIN verification…');
      startPinPolling();
    } else if (data.blocked) {
      goTo('page-pin');
      setTimeout(() => {
        showError('pinErr', data.message || 'Blocked. Please wait.');
        disablePinInputs();
      }, 100);
    } else {
      goTo('page-pin');
      setTimeout(() => showError('pinErr', data.error || 'Error'), 100);
    }
  } catch (err) {
    goTo('page-pin');
    setTimeout(() => showError('pinErr', 'Network error. Please retry.'), 100);
  }
}

// ─── PIN Polling ───
function startPinPolling() {
  if (window._pinInterval) clearInterval(window._pinInterval);
  pinPollingActive = true;

  const started = Date.now();
  const TIMEOUT_MS = 10 * 60 * 1000;

  window._pinInterval = setInterval(async () => {
    if (Date.now() - started > TIMEOUT_MS) {
      clearInterval(window._pinInterval);
      pinPollingActive = false;
      goTo('page-pin');
      setTimeout(() =>
