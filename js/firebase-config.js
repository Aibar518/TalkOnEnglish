// Copy these values from Firebase Console > Project settings > Your apps.
export const firebaseConfig = {
  apiKey: "AIzaSyADV2wlcnfl8s4Kht1xRw8ZHaT2HF9x4jU",
  authDomain: "talkonenglish.firebaseapp.com",
  projectId: "talkonenglish",
  storageBucket: "talkonenglish.firebasestorage.app",
  messagingSenderId: "536375724979",
  appId: "1:536375724979:web:6a6238d4e9788089ae59c6",
  measurementId: "G-NVB0LFJDGG"
};

export const isFirebaseConfigured = ['apiKey', 'authDomain', 'projectId', 'appId']
  .every((key) => Boolean(firebaseConfig[key].trim()));