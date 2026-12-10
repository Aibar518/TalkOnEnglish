import {
  doc,
  getDoc,
  getFirestore,
  serverTimestamp,
  setDoc
} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js';

const syncDelay = 700;
const progressOwnerStorageKey = 'talkOnEnglish.progressOwnerUid';

function readObject(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || '{}');
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch (error) {
    return {};
  }
}

function readArray(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(value) ? value : [];
  } catch (error) {
    return [];
  }
}

function asObject(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

function getLocalProgress() {
  return {
    vocabulary: {
      learnedWordIds: readArray('learned_words'),
      scores: readObject('vocab_scores')
    },
    grammar: {
      scores: readObject('grammar_progress'),
      totals: readObject('grammar_progress_totals')
    },
    reading: {
      results: readObject('reading_progress')
    },
    listening: {
      scores: readObject('listening_scores')
    },
    tests: {
      bestScores: readObject('level_tests_scores')
    },
    analytics: {
      summary: readObject('talkOnEnglish.analytics'),
      dailyActivity: readArray('daily_activity')
    }
  };
}

function normalizeProgress(progress) {
  const data = asObject(progress);
  const vocabulary = asObject(data.vocabulary);
  const grammar = asObject(data.grammar);
  const reading = asObject(data.reading);
  const listening = asObject(data.listening);
  const tests = asObject(data.tests);
  const analytics = asObject(data.analytics);

  return {
    vocabulary: {
      learnedWordIds: asArray(vocabulary.learnedWordIds),
      scores: asObject(vocabulary.scores)
    },
    grammar: {
      scores: asObject(grammar.scores),
      totals: asObject(grammar.totals)
    },
    reading: { results: asObject(reading.results) },
    listening: { scores: asObject(listening.scores) },
    tests: { bestScores: asObject(tests.bestScores) },
    analytics: {
      summary: asObject(analytics.summary),
      dailyActivity: asArray(analytics.dailyActivity)
    }
  };
}

function restoreLocalProgress(progress, uid) {
  localStorage.setItem('learned_words', JSON.stringify(progress.vocabulary.learnedWordIds));
  localStorage.setItem('vocab_scores', JSON.stringify(progress.vocabulary.scores));
  localStorage.setItem('grammar_progress', JSON.stringify(progress.grammar.scores));
  localStorage.setItem('grammar_progress_totals', JSON.stringify(progress.grammar.totals));
  localStorage.setItem('reading_progress', JSON.stringify(progress.reading.results));
  localStorage.setItem('listening_scores', JSON.stringify(progress.listening.scores));
  localStorage.setItem('level_tests_scores', JSON.stringify(progress.tests.bestScores));
  localStorage.setItem('talkOnEnglish.analytics', JSON.stringify(progress.analytics.summary));
  localStorage.setItem('daily_activity', JSON.stringify(progress.analytics.dailyActivity));
  localStorage.setItem(progressOwnerStorageKey, uid);
}

function dispatchSyncStatus(message, type) {
  window.dispatchEvent(new CustomEvent('cloud-progress-sync-status', {
    detail: { message, type }
  }));
}

export function initializeFirestoreProgressSync(app) {
  const db = getFirestore(app);
  let activeUid = null;
  let isHydrated = false;
  let pendingWrite = null;
  let lastSavedProgress = '';

  function reportSyncError(error) {
    console.error('Firestore progress synchronization failed.', error);
    dispatchSyncStatus(
      `Cloud sync failed. Progress remains on this device. (${error.code || 'unknown error'})`,
      'error'
    );
  }

  async function synchronizeUser(user) {
    window.clearTimeout(pendingWrite);
    pendingWrite = null;
    activeUid = user?.uid || null;
    isHydrated = false;
    lastSavedProgress = '';

    if (!user) return;

    const uid = user.uid;
    const userRef = doc(db, 'users', uid);

    try {
      const userSnapshot = await getDoc(userRef);
      if (activeUid !== uid) return;

      let progress;
      const profile = {
        email: user.email || null,
        displayName: user.displayName || null,
        lastLogin: serverTimestamp()
      };

      if (userSnapshot.exists()) {
        progress = normalizeProgress(userSnapshot.data().progress);
        restoreLocalProgress(progress, uid);
        await setDoc(userRef, { profile, updatedAt: serverTimestamp() }, { merge: true });
      } else {
        const progressOwnerUid = localStorage.getItem(progressOwnerStorageKey);
        const canImportLocalProgress = !progressOwnerUid || progressOwnerUid === uid;
        progress = canImportLocalProgress
          ? normalizeProgress(getLocalProgress())
          : normalizeProgress({});
        if (!canImportLocalProgress) restoreLocalProgress(progress, uid);
        await setDoc(userRef, {
          profile,
          progress,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        }, { merge: true });
        localStorage.setItem(progressOwnerStorageKey, uid);
      }

      if (activeUid !== uid) return;
      isHydrated = true;
      lastSavedProgress = JSON.stringify(getLocalProgress());
      window.dispatchEvent(new CustomEvent('cloud-progress-loaded'));
      window.dispatchEvent(new CustomEvent('learning-progress-updated'));
      dispatchSyncStatus('Cloud progress synced.', 'success');
    } catch (error) {
      if (activeUid === uid) reportSyncError(error);
    }
  }

  async function saveProgress(uid) {
    const progress = getLocalProgress();
    const serializedProgress = JSON.stringify(progress);
    if (!isHydrated || activeUid !== uid || serializedProgress === lastSavedProgress) return;

    try {
      await setDoc(doc(db, 'users', uid), {
        progress,
        updatedAt: serverTimestamp()
      }, { merge: true });
      if (activeUid === uid) {
        lastSavedProgress = serializedProgress;
        dispatchSyncStatus('Cloud progress synced.', 'success');
      }
    } catch (error) {
      if (activeUid === uid) reportSyncError(error);
    }
  }

  window.addEventListener('learning-progress-updated', () => {
    if (!activeUid || !isHydrated) return;
    window.clearTimeout(pendingWrite);
    const uid = activeUid;
    pendingWrite = window.setTimeout(() => {
      pendingWrite = null;
      saveProgress(uid);
    }, syncDelay);
  });

  return synchronizeUser;
}
