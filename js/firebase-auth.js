import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js';
import {
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile
} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js';
import { initializeFirestoreProgressSync } from './firestore-sync.js';
import { firebaseConfig, isFirebaseConfigured } from './firebase-config.js';

const authStatus = document.getElementById('auth-status');
const authForm = document.getElementById('auth-form');
const authSubmit = document.getElementById('auth-submit');
const authModeTabs = document.querySelectorAll('[data-auth-mode]');
const profileModal = document.getElementById('profile-modal');
const headerAuthButton = document.getElementById('profile-button');
const signOutButton = document.getElementById('signout-btn');
const googleSignInButton = document.getElementById('google-signin-btn');
const guestButton = document.getElementById('guest-signin-btn');

let auth = null;
let synchronizeProgress = async () => {};
let currentUser = null;
let authMode = 'login';
let initializationError = '';
let firestoreInitializationError = '';

function setAuthStatus(message, type = '') {
  if (!authStatus) return;
  authStatus.textContent = message;
  authStatus.dataset.type = type;
}

function openProfileModal(mode = 'login') {
  profileModal?.classList.remove('hidden');
  setAuthMode(mode);
}

function closeProfileModal() {
  profileModal?.classList.add('hidden');
}

function setAuthMode(mode) {
  authMode = mode;
  authModeTabs.forEach((tab) => {
    const active = tab.dataset.authMode === mode;
    tab.classList.toggle('active', active);
    tab.setAttribute('aria-selected', String(active));
  });
  document.querySelectorAll('.auth-name-row').forEach((element) => {
    element.classList.toggle('hidden', mode !== 'register');
  });

  const passwordInput = document.getElementById('auth-password');
  if (authSubmit) authSubmit.textContent = mode === 'register' ? 'Create account' : 'Login';
  if (passwordInput) {
    passwordInput.autocomplete = mode === 'register' ? 'new-password' : 'current-password';
  }
  setAuthStatus('');
}

function renderUser(user) {
  currentUser = user;
  const avatar = document.querySelector('.profile-avatar');
  const greeting = document.querySelector('.user-greeting');
  const profileStatus = document.querySelector('.profile-status');
  const loggedIn = Boolean(user);

  if (avatar) {
    avatar.replaceChildren();
    avatar.classList.toggle('has-image', Boolean(user?.photoURL));
    if (user?.photoURL) {
      const image = document.createElement('img');
      image.src = user.photoURL;
      image.alt = '';
      image.referrerPolicy = 'no-referrer';
      avatar.appendChild(image);
    } else {
      avatar.textContent = user ? (user.displayName || user.email || 'L').charAt(0).toUpperCase() : 'G';
    }
  }

  if (greeting) {
    greeting.textContent = user
      ? user.displayName || user.email || 'Learner'
      : 'Welcome, dear guest!';
  }
  if (profileStatus) profileStatus.textContent = loggedIn ? 'Signed in' : 'Ready to learn';
  if (headerAuthButton) headerAuthButton.textContent = loggedIn ? 'Sign out' : 'Sign In / Register';
  signOutButton?.classList.toggle('hidden', !loggedIn);
}

function messageForAuthError(error) {
  const messages = {
    'auth/email-already-in-use': 'An account with this email already exists. Try signing in.',
    'auth/invalid-email': 'Enter a valid email address.',
    'auth/invalid-credential': 'Incorrect email or password.',
    'auth/invalid-login-credentials': 'Incorrect email or password.',
    'auth/user-not-found': 'No account found for this email. Register first.',
    'auth/wrong-password': 'Incorrect password.',
    'auth/weak-password': 'Password is too weak. Use at least 6 characters.',
    'auth/too-short-password': 'Password is too weak. Use at least 6 characters.',
    'auth/operation-not-allowed': 'This sign-in method is disabled in Firebase Console.',
    'auth/popup-closed-by-user': 'The Google sign-in window was closed before completing sign-in.',
    'auth/popup-blocked': 'Your browser blocked the Google sign-in popup. Allow popups and try again.',
    'auth/unauthorized-domain': 'This domain is not authorized in Firebase Authentication.',
    'auth/too-many-requests': 'Too many attempts. Wait a moment and try again.',
    'auth/network-request-failed': 'Network error. Check your internet connection and try again.'
  };
  return messages[error.code] || `Authentication failed (${error.code || 'unknown error'}). Please try again.`;
}

function showFirebaseSetupError() {
  setAuthStatus(
    initializationError || 'Firebase is not configured. Add your project settings to js/firebase-config.js.',
    'error'
  );
}

async function submitEmailAuth(event) {
  event.preventDefault();
  if (!auth) {
    showFirebaseSetupError();
    return;
  }

  const email = document.getElementById('auth-email').value.trim();
  const password = document.getElementById('auth-password').value;
  const name = document.getElementById('auth-name').value.trim();
  if (authSubmit) authSubmit.disabled = true;

  try {
    if (authMode === 'register') {
      const credential = await createUserWithEmailAndPassword(auth, email, password);
      const displayName = name || email.split('@')[0];
      await updateProfile(credential.user, { displayName });
      renderUser(credential.user);
      setAuthStatus('Account created and signed in.', 'success');
    } else {
      await signInWithEmailAndPassword(auth, email, password);
      setAuthStatus('Signed in successfully.', 'success');
    }
    window.setTimeout(closeProfileModal, 650);
  } catch (error) {
    setAuthStatus(messageForAuthError(error), 'error');
  } finally {
    if (authSubmit) authSubmit.disabled = false;
  }
}

async function signInWithGoogle() {
  if (!auth) {
    showFirebaseSetupError();
    return;
  }

  googleSignInButton.disabled = true;
  try {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    await signInWithPopup(auth, provider);
    setAuthStatus('Signed in with Google.', 'success');
    window.setTimeout(closeProfileModal, 650);
  } catch (error) {
    setAuthStatus(messageForAuthError(error), 'error');
  } finally {
    googleSignInButton.disabled = false;
  }
}

async function signOutCurrentUser() {
  if (!auth) {
    showFirebaseSetupError();
    return;
  }

  try {
    await signOut(auth);
    setAuthStatus('Signed out successfully.', 'success');
  } catch (error) {
    setAuthStatus(messageForAuthError(error), 'error');
  }
}

if (isFirebaseConfigured) {
  try {
    const app = initializeApp(firebaseConfig);
    auth = getAuth(app);
    try {
      synchronizeProgress = initializeFirestoreProgressSync(app);
    } catch (error) {
      firestoreInitializationError = `Firestore could not be initialized: ${error.message}`;
      console.error(firestoreInitializationError, error);
    }
  } catch (error) {
    initializationError = `Firebase could not be initialized: ${error.message}`;
    console.error(initializationError, error);
  }
}

async function handleAuthStateChange(user) {
  renderUser(user);
  if (user && firestoreInitializationError) {
    setAuthStatus(firestoreInitializationError, 'error');
    const profileStatus = document.querySelector('.profile-status');
    if (profileStatus) profileStatus.textContent = 'Cloud sync error';
    return;
  }
  await synchronizeProgress(user);
}

if (auth) {
  onAuthStateChanged(
    auth,
    handleAuthStateChange,
    (error) => {
      console.error('Firebase auth state could not be loaded.', error);
      setAuthStatus(messageForAuthError(error), 'error');
    }
  );
} else {
  renderUser(null);
}

authForm?.addEventListener('submit', submitEmailAuth);
googleSignInButton?.addEventListener('click', signInWithGoogle);
signOutButton?.addEventListener('click', signOutCurrentUser);
headerAuthButton?.addEventListener('click', () => {
  if (currentUser) {
    signOutCurrentUser();
  } else {
    openProfileModal('login');
  }
});
authModeTabs.forEach((tab) => {
  tab.addEventListener('click', () => setAuthMode(tab.dataset.authMode));
});
guestButton?.addEventListener('click', () => {
  setAuthStatus('Continuing as a guest. Your progress is saved locally on this device.', 'success');
  window.setTimeout(closeProfileModal, 650);
});

setAuthMode('login');

window.addEventListener('cloud-progress-sync-status', (event) => {
  const { message, type } = event.detail || {};
  setAuthStatus(message || 'Cloud progress synchronization status changed.', type || '');
  const profileStatus = document.querySelector('.profile-status');
  if (profileStatus && currentUser) {
    profileStatus.textContent = type === 'error' ? 'Cloud sync error' : 'Progress synced';
  }
});
