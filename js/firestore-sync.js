import {
  doc,
  getDoc,
  getFirestore,
  serverTimestamp,
  setDoc
} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js';

const syncDelay = 700;
const progressOwnerStorageKey = 'talkOnEnglish.progressOwnerUid';
const userProgressStorageKeys = [
  'learned_words',
  'vocab_scores',
  'favorite_words',
  'grammar_progress',
  'grammar_progress_totals',
  'talkOnEnglish.tenseMiniQuizzes',
  'reading_progress',
  'listening_scores',
  'level_tests_scores',
  'talkOnEnglish.analytics',
  'talkOnEnglish.topicStats',
  'talkOnEnglish.speakingSessions',
  'daily_activity',
  progressOwnerStorageKey
];

export function clearLocalProgress() {
  userProgressStorageKeys.forEach((key) => {
    localStorage.removeItem(key);
    sessionStorage.removeItem(key);
  });
  window.dispatchEvent(new CustomEvent('user-progress-reset'));
}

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

function mergeArrays(cloudValues, guestValues) {
  return [...new Set([...cloudValues, ...guestValues])];
}

function mergeNumericMaps(cloudValues, guestValues) {
  const merged = { ...cloudValues };
  Object.entries(guestValues).forEach(([key, value]) => {
    if (!Number.isFinite(Number(merged[key])) || Number(value) > Number(merged[key])) {
      merged[key] = value;
    }
  });
  return merged;
}

function mergeBestResults(cloudResults, guestResults) {
  const merged = { ...cloudResults };
  Object.entries(guestResults).forEach(([key, guestResult]) => {
    const cloudResult = merged[key];
    if (!cloudResult) {
      merged[key] = guestResult;
      return;
    }
    const cloudRatio = Number(cloudResult.total) ? Number(cloudResult.score) / Number(cloudResult.total) : 0;
    const guestRatio = Number(guestResult.total) ? Number(guestResult.score) / Number(guestResult.total) : 0;
    if (guestRatio > cloudRatio) merged[key] = guestResult;
  });
  return merged;
}

function mergeGrammarProgress(cloud, guest) {
  const scores = { ...cloud.scores };
  const totals = { ...cloud.totals };
  Object.entries(guest.scores).forEach(([key, guestScore]) => {
    if (!Object.prototype.hasOwnProperty.call(scores, key)) {
      scores[key] = guestScore;
      if (guest.totals[key] !== undefined) totals[key] = guest.totals[key];
      return;
    }
    const cloudTotal = Number(totals[key]) || 0;
    const guestTotal = Number(guest.totals[key]) || 0;
    const cloudRatio = cloudTotal ? Number(scores[key]) / cloudTotal : 0;
    const guestRatio = guestTotal ? Number(guestScore) / guestTotal : 0;
    if (guestRatio > cloudRatio) {
      scores[key] = guestScore;
      if (guest.totals[key] !== undefined) totals[key] = guest.totals[key];
    }
  });
  return {
    scores,
    totals,
    miniQuizzes: { ...guest.miniQuizzes, ...cloud.miniQuizzes }
  };
}

function mergeDailyActivity(cloudDays, guestDays) {
  const daysByDate = new Map(cloudDays.map((day) => [day.date, day]));
  guestDays.forEach((guestDay) => {
    const cloudDay = daysByDate.get(guestDay.date);
    if (!cloudDay) {
      daysByDate.set(guestDay.date, guestDay);
      return;
    }
    daysByDate.set(guestDay.date, {
      ...cloudDay,
      correct: Math.max(Number(cloudDay.correct) || 0, Number(guestDay.correct) || 0),
      total: Math.max(Number(cloudDay.total) || 0, Number(guestDay.total) || 0)
    });
  });
  return [...daysByDate.values()].sort((left, right) => left.date.localeCompare(right.date));
}

function mergeTopicStats(cloudStats, localStats) {
  const merged = { ...cloudStats };
  Object.entries(localStats).forEach(([key, local]) => {
    const cloud = merged[key];
    if (!cloud) { merged[key] = local; return; }
    const localDate = Date.parse(local.lastPracticed || '') || 0;
    const cloudDate = Date.parse(cloud.lastPracticed || '') || 0;
    merged[key] = {
      ...cloud,
      ...local,
      attempts: (Number(cloud.attempts) || 0) + (Number(local.attempts) || 0),
      errors: (Number(cloud.errors) || 0) + (Number(local.errors) || 0),
      name: localDate > cloudDate ? local.name : cloud.name,
      lastPracticed: new Date(Math.max(localDate, cloudDate)).toISOString()
    };
  });
  return merged;
}

function mergeSpeakingSessions(cloudSessions, localSessions) {
  const sessionsById = new Map();
  [...cloudSessions, ...localSessions].forEach((session) => {
    if (session && typeof session === 'object' && session.id) {
      sessionsById.set(String(session.id), session);
    }
  });
  return [...sessionsById.values()]
    .sort((left, right) => (Date.parse(left.finishedAt) || 0) - (Date.parse(right.finishedAt) || 0))
    .slice(-50);
}

function getLocalProgress() {
  return {
    vocabulary: {
      learnedWordIds: readArray('learned_words'),
      favorites: readArray('favorite_words'),
      scores: readObject('vocab_scores')
    },
    grammar: {
      scores: readObject('grammar_progress'),
      totals: readObject('grammar_progress_totals'),
      miniQuizzes: readObject('talkOnEnglish.tenseMiniQuizzes')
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
    },
    speaking: {
      sessions: readArray('talkOnEnglish.speakingSessions')
    },
    topicStats: readObject('talkOnEnglish.topicStats')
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
  const speaking = asObject(data.speaking);

  return {
    vocabulary: {
      learnedWordIds: asArray(vocabulary.learnedWordIds),
      favorites: asArray(vocabulary.favorites),
      scores: asObject(vocabulary.scores)
    },
    grammar: {
      scores: asObject(grammar.scores),
      totals: asObject(grammar.totals),
      miniQuizzes: asObject(grammar.miniQuizzes)
    },
    reading: { results: asObject(reading.results) },
    listening: { scores: asObject(listening.scores) },
    tests: { bestScores: asObject(tests.bestScores) },
    analytics: {
      summary: asObject(analytics.summary),
      dailyActivity: asArray(analytics.dailyActivity)
    },
    speaking: { sessions: asArray(speaking.sessions) },
    topicStats: asObject(data.topicStats)
  };
}

function hasProgress(progress) {
  return JSON.stringify(progress) !== JSON.stringify(normalizeProgress({}));
}

function mergeGuestProgress(cloud, guest) {
  return {
    vocabulary: {
      learnedWordIds: mergeArrays(cloud.vocabulary.learnedWordIds, guest.vocabulary.learnedWordIds),
      favorites: mergeArrays(cloud.vocabulary.favorites, guest.vocabulary.favorites),
      scores: mergeNumericMaps(cloud.vocabulary.scores, guest.vocabulary.scores)
    },
    grammar: mergeGrammarProgress(cloud.grammar, guest.grammar),
    reading: { results: mergeBestResults(cloud.reading.results, guest.reading.results) },
    listening: { scores: mergeNumericMaps(cloud.listening.scores, guest.listening.scores) },
    tests: { bestScores: mergeNumericMaps(cloud.tests.bestScores, guest.tests.bestScores) },
    analytics: {
      summary: mergeNumericMaps(cloud.analytics.summary, guest.analytics.summary),
      dailyActivity: mergeDailyActivity(cloud.analytics.dailyActivity, guest.analytics.dailyActivity)
    },
    speaking: {
      sessions: mergeSpeakingSessions(cloud.speaking.sessions, guest.speaking.sessions)
    },
    topicStats: mergeTopicStats(cloud.topicStats, guest.topicStats)
  };
}

function restoreLocalProgress(progress, uid) {
  localStorage.setItem('learned_words', JSON.stringify(progress.vocabulary.learnedWordIds));
  localStorage.setItem('favorite_words', JSON.stringify(progress.vocabulary.favorites));
  localStorage.setItem('vocab_scores', JSON.stringify(progress.vocabulary.scores));
  localStorage.setItem('grammar_progress', JSON.stringify(progress.grammar.scores));
  localStorage.setItem('grammar_progress_totals', JSON.stringify(progress.grammar.totals));
  localStorage.setItem('talkOnEnglish.tenseMiniQuizzes', JSON.stringify(progress.grammar.miniQuizzes));
  localStorage.setItem('reading_progress', JSON.stringify(progress.reading.results));
  localStorage.setItem('listening_scores', JSON.stringify(progress.listening.scores));
  localStorage.setItem('level_tests_scores', JSON.stringify(progress.tests.bestScores));
  localStorage.setItem('talkOnEnglish.analytics', JSON.stringify(progress.analytics.summary));
  localStorage.setItem('daily_activity', JSON.stringify(progress.analytics.dailyActivity));
  localStorage.setItem('talkOnEnglish.speakingSessions', JSON.stringify(progress.speaking.sessions));
  localStorage.setItem('talkOnEnglish.topicStats', JSON.stringify(progress.topicStats));
  localStorage.setItem(progressOwnerStorageKey, uid);
}

function dispatchSyncStatus(message, type) {
  window.dispatchEvent(new CustomEvent('cloud-progress-sync-status', {
    detail: { message, type }
  }));
}

function setCloudSyncing(syncing, detail = {}) {
  window.talkOnEnglishCloudSyncing = syncing;
  window.dispatchEvent(new CustomEvent(
    syncing ? 'cloud-progress-sync-started' : 'cloud-progress-sync-finished',
    { detail }
  ));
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
    setCloudSyncing(false, { error: true });
  }

  async function synchronizeUser(user) {
    window.clearTimeout(pendingWrite);
    pendingWrite = null;
    const previousUid = activeUid;
    const nextUid = user?.uid || null;
    isHydrated = false;
    lastSavedProgress = '';

    if (!nextUid) {
      activeUid = null;
      if (previousUid || localStorage.getItem(progressOwnerStorageKey)) {
        clearLocalProgress();
      }
      setCloudSyncing(false);
      return;
    }

    const previousOwnerUid = localStorage.getItem(progressOwnerStorageKey);
    const accountChanged = Boolean(
      (previousUid && previousUid !== nextUid)
      || (previousOwnerUid && previousOwnerUid !== nextUid)
    );
    activeUid = nextUid;
    if (accountChanged) clearLocalProgress();
    setCloudSyncing(true);

    const uid = nextUid;
    const userRef = doc(db, 'users', uid);

    try {
      const userSnapshot = await getDoc(userRef);
      if (activeUid !== uid) return;

      let progress;
      let progressChanged = false;
      const displayName = String(user.displayName || '').trim().slice(0, 40).trim();
      const profile = {
        email: user.email ? user.email.trim() : null,
        displayName: displayName.length >= 2 ? displayName : null,
        lastLogin: serverTimestamp()
      };

      if (userSnapshot.exists()) {
        const cloudProgress = normalizeProgress(userSnapshot.data().progress);
        const localProgress = normalizeProgress(getLocalProgress());
        const hasUnownedGuestProgress = !previousUid
          && !previousOwnerUid
          && !accountChanged
          && hasProgress(localProgress);
        progress = hasUnownedGuestProgress
          ? mergeGuestProgress(cloudProgress, localProgress)
          : cloudProgress;
        progressChanged = JSON.stringify(progress) !== JSON.stringify(cloudProgress);
        const profileUpdate = { profile, updatedAt: serverTimestamp() };
        if (progressChanged) profileUpdate.progress = progress;
        await setDoc(userRef, profileUpdate, { merge: true });
        if (activeUid !== uid) return;
        restoreLocalProgress(progress, uid);
      } else {
        const canImportLocalProgress = !accountChanged;
        progress = canImportLocalProgress
          ? normalizeProgress(getLocalProgress())
          : normalizeProgress({});
        await setDoc(userRef, {
          profile,
          progress,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        }, { merge: true });
        if (activeUid !== uid) return;
        if (!canImportLocalProgress) restoreLocalProgress(progress, uid);
        localStorage.setItem(progressOwnerStorageKey, uid);
      }

      if (activeUid !== uid) return;
      isHydrated = true;
      lastSavedProgress = JSON.stringify(getLocalProgress());
      window.dispatchEvent(new CustomEvent('cloud-progress-loaded'));
      window.dispatchEvent(new CustomEvent('learning-progress-updated'));
      setCloudSyncing(false, { guestProgressMerged: progressChanged });
      if (progressChanged) {
        dispatchSyncStatus('Cloud progress synced. Guest progress was safely merged.', 'success');
      } else {
        dispatchSyncStatus('Cloud progress synced.', 'success');
      }
    } catch (error) {
      if (activeUid === uid) reportSyncError(error);
    }
  }

  let writeQueue = Promise.resolve();

  function saveProgress(uid) {
    writeQueue = writeQueue.catch(() => {}).then(async () => {
      if (!isHydrated || activeUid !== uid) return;
      const progress = getLocalProgress();
      const serializedProgress = JSON.stringify(progress);
      if (serializedProgress === lastSavedProgress) return;

      await setDoc(doc(db, 'users', uid), {
        progress,
        updatedAt: serverTimestamp()
      }, { merge: true });
      if (activeUid === uid) {
        lastSavedProgress = serializedProgress;
        dispatchSyncStatus('Cloud progress synced.', 'success');
      }
    }).catch((error) => {
      if (activeUid === uid) reportSyncError(error);
    });
  }

  window.addEventListener('learning-progress-updated', () => {
    if (!activeUid || !isHydrated) return;
    window.clearTimeout(pendingWrite);
    const uid = activeUid;
    pendingWrite = window.setTimeout(() => {
      pendingWrite = null;
      if (activeUid === uid && isHydrated) saveProgress(uid);
    }, syncDelay);
  });

  return synchronizeUser;
}
