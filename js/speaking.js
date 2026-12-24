/**
 * TalkOnEnglish - Lumo Speaking Practice.
 */

document.addEventListener('DOMContentLoaded', () => {
  const scenarios = [
    {
      id: 'daily-small-talk',
      name: 'Daily Small Talk',
      description: 'Chat about your day, interests, and everyday plans.',
      level: 'A2-B1',
      prompt: 'Everyday small talk. Keep each reply short and natural, ask one friendly follow-up question, and help the learner keep the conversation going.',
      opening: 'Hi! It is nice to see you. How has your day been so far?'
    },
    {
      id: 'cafe',
      name: 'Ordering at a Café',
      description: 'Order a drink and a snack, ask questions, and pay at a café.',
      level: 'A2',
      prompt: 'Role-play ordering at a café. You are the barista and the learner is the customer. Ask one question at a time and keep the interaction realistic.',
      opening: 'Hello! Welcome in. What can I get started for you today?'
    },
    {
      id: 'job-interview',
      name: 'Job Interview',
      description: 'Practice answering common interview questions with confidence.',
      level: 'B1-B2',
      prompt: 'Role-play a supportive but realistic job interview. You are the interviewer. Ask one question at a time, then respond naturally to the learner’s answer.',
      opening: 'Thanks for coming in today. To start, could you tell me a little about yourself?'
    },
    {
      id: 'airport-travel',
      name: 'Airport & Travel',
      description: 'Handle check-in, directions, and common travel questions.',
      level: 'A2-B1',
      prompt: 'Role-play a helpful airport staff member assisting a traveler. Ask one question at a time and use clear, practical English.',
      opening: 'Good morning. Where are you flying to today?'
    },
    {
      id: 'ielts-speaking',
      name: 'IELTS Speaking Practice',
      description: 'Build longer answers and explain your ideas clearly.',
      level: 'B2-C1',
      prompt: 'Run an IELTS-style speaking practice. Ask one question at a time, let the learner develop their answer, and follow up on what they say. Do not score or interrupt unless asked.',
      opening: 'Let’s practise speaking about experiences. What is a place you have visited that you would recommend to other people?'
    },
    {
      id: 'free-conversation',
      name: 'Free Conversation',
      description: 'Choose any topic and have an open, relaxed conversation.',
      level: 'A2-C1',
      prompt: 'Have a relaxed, open English conversation. Follow the learner’s interests, keep the exchange natural, and ask one relevant follow-up question.',
      opening: 'What would you like to talk about today?'
    }
  ];
  const sessionsStorageKey = 'talkOnEnglish.speakingSessions';
  const scenarioPicker = document.getElementById('speaking-scenario-picker');
  const scenarioGrid = document.getElementById('speaking-scenario-grid');
  const practiceView = document.getElementById('speaking-practice');
  const scenarioTitle = document.getElementById('speaking-scenario-title');
  const scenarioDescription = document.getElementById('speaking-scenario-description');
  const transcript = document.getElementById('speaking-transcript');
  const form = document.getElementById('speaking-form');
  const input = document.getElementById('speaking-input');
  const sendButton = document.getElementById('speaking-send-btn');
  const finishButton = document.getElementById('speaking-finish-btn');
  const restartButton = document.getElementById('speaking-restart-btn');
  const changeScenarioButton = document.getElementById('speaking-change-scenario-btn');
  const summary = document.getElementById('speaking-summary');
  const summaryDetails = document.getElementById('speaking-summary-details');
  const summaryNote = document.getElementById('speaking-summary-note');
  const summaryRestartButton = document.getElementById('speaking-summary-restart-btn');
  const summaryChangeButton = document.getElementById('speaking-summary-change-btn');
  const microphoneButton = document.getElementById('speaking-mic-btn');
  const voiceStatus = document.getElementById('speaking-voice-status');
  const languageSelect = document.getElementById('speaking-language');
  const autoPlay = document.getElementById('speaking-autoplay');

  if (!scenarioPicker || !scenarioGrid || !practiceView || !transcript || !form || !input) {
    console.error('Speaking module markup is incomplete.');
    return;
  }

  let currentScenario = null;
  let conversationHistory = [];
  let learnerReplies = [];
  let sessionStartedAt = null;
  let sessionCompleted = false;
  let isSending = false;
  let recognition = null;
  let mediaRecorder = null;
  let microphoneStream = null;
  let recordingChunks = [];
  let recordingTimer = null;
  let recordingActive = false;
  let recordingMode = '';
  let isStartingRecording = false;
  let isStoppingRecording = false;
  let cancelPendingRecordingStart = false;
  let isTranscribing = false;
  let activeSpeechUtterance = null;
  let activeSpeechButton = null;
  const maxAudioBase64Length = 2_500_000;
  const supportsMediaRecorder = Boolean(
    navigator.mediaDevices
    && typeof navigator.mediaDevices.getUserMedia === 'function'
    && typeof window.MediaRecorder === 'function'
  );
  const supportsSpeechRecognition = Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);

  function escapeHtml(value) {
    return String(value)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#039;');
  }

  function sanitizeReply(value) {
    return typeof window.sanitizeLumoText === 'function'
      ? window.sanitizeLumoText(value)
      : String(value || '');
  }

  function readSavedSessions() {
    try {
      const saved = JSON.parse(localStorage.getItem(sessionsStorageKey) || '[]');
      return Array.isArray(saved) ? saved : [];
    } catch (error) {
      console.error('Could not read Speaking practice history.', error);
      return [];
    }
  }

  function setVoiceStatus(message, state = '') {
    if (!voiceStatus) return;
    voiceStatus.textContent = message;
    voiceStatus.classList.toggle('is-error', state === 'error');
    voiceStatus.classList.toggle('is-recording', state === 'recording');
  }

  function setReadyVoiceStatus() {
    if (supportsMediaRecorder) {
      setVoiceStatus('Type a reply, or record up to 60 seconds for transcription.');
    } else if (supportsSpeechRecognition) {
      setVoiceStatus('Audio transcription is not supported here. Browser speech recognition is available, or type your reply.');
    } else {
      setVoiceStatus('Voice input is not supported in this browser. You can still type and send your replies.');
    }
  }

  function renderScenarioCards() {
    scenarioGrid.innerHTML = scenarios.map((scenario) => `
      <button class="speaking-scenario-card" type="button" data-speaking-scenario="${escapeHtml(scenario.id)}">
        <span class="speaking-scenario-level">${escapeHtml(scenario.level)}</span>
        <span class="speaking-scenario-name">${escapeHtml(scenario.name)}</span>
        <span class="speaking-scenario-description">${escapeHtml(scenario.description)}</span>
        <span class="speaking-scenario-start">Start conversation <span aria-hidden="true">→</span></span>
      </button>
    `).join('');
  }

  function addTranscriptMessage(role, text) {
    const message = document.createElement('article');
    message.className = `speaking-message speaking-message-${role}`;
    message.setAttribute('aria-label', role === 'lumo' ? 'Lumo' : 'Your reply');
    const copy = document.createElement('p');
    copy.className = 'speaking-message-text';
    copy.textContent = role === 'lumo' ? sanitizeReply(text) : text;
    message.appendChild(copy);

    if (role === 'lumo') {
      const listenButton = document.createElement('button');
      listenButton.className = 'speaking-listen-btn';
      listenButton.type = 'button';
      listenButton.textContent = 'Listen';
      listenButton.setAttribute('aria-label', 'Listen to Lumo’s reply');
      listenButton.addEventListener('click', () => speakReply(copy.textContent, listenButton));
      message.appendChild(listenButton);
      if (autoPlay?.checked) speakReply(copy.textContent, listenButton);
    }

    transcript.appendChild(message);
    transcript.scrollTop = transcript.scrollHeight;
    return message;
  }

  function addNotice(text, isError = false) {
    const notice = document.createElement('p');
    notice.className = `speaking-notice${isError ? ' is-error' : ''}`;
    notice.setAttribute('role', isError ? 'alert' : 'status');
    notice.textContent = text;
    transcript.appendChild(notice);
    transcript.scrollTop = transcript.scrollHeight;
  }

  function clearActiveSpeech() {
    if (activeSpeechButton) activeSpeechButton.disabled = false;
    if (activeSpeechUtterance) {
      activeSpeechUtterance.onend = null;
      activeSpeechUtterance.onerror = null;
    }
    activeSpeechUtterance = null;
    activeSpeechButton = null;
  }

  function cancelSpeechPlayback() {
    clearActiveSpeech();
    if (window.speechSynthesis) window.speechSynthesis.cancel();
  }

  function speakReply(text, button) {
    const synth = window.speechSynthesis;
    const Utterance = window.SpeechSynthesisUtterance;
    if (!synth || typeof Utterance !== 'function') {
      if (button) button.disabled = false;
      setVoiceStatus('Voice playback is not available in this browser. You can continue by reading the replies.', 'error');
      return;
    }

    clearActiveSpeech();
    synth.cancel();
    const utterance = new Utterance(text);
    utterance.lang = languageSelect?.value || 'en-US';
    const requestedLanguage = utterance.lang.toLowerCase();
    const voices = synth.getVoices();
    utterance.voice = voices.find((voice) => voice.lang.toLowerCase() === requestedLanguage)
      || voices.find((voice) => voice.lang.toLowerCase().startsWith(requestedLanguage.slice(0, 2)))
      || null;
    if (button) button.disabled = true;
    activeSpeechButton = button || null;
    activeSpeechUtterance = utterance;
    utterance.onend = () => {
      if (activeSpeechUtterance !== utterance) return;
      clearActiveSpeech();
    };
    utterance.onerror = () => {
      if (activeSpeechUtterance !== utterance) return;
      clearActiveSpeech();
      setVoiceStatus('The reply could not be played. You can continue by reading it.', 'error');
    };
    try {
      synth.speak(utterance);
    } catch (error) {
      clearActiveSpeech();
      console.error('Could not play the reply voice.', error);
      setVoiceStatus('The reply could not be played. You can continue by reading it.', 'error');
    }
  }

  function updateMicrophoneButton() {
    if (!microphoneButton) return;
    microphoneButton.classList.toggle('is-recording', recordingActive);
    microphoneButton.setAttribute('aria-pressed', String(recordingActive));
    microphoneButton.disabled = isStartingRecording || isStoppingRecording || isTranscribing;
    microphoneButton.innerHTML = isTranscribing
      ? '<span aria-hidden="true">⏳</span> Transcribing...'
      : isStoppingRecording
        ? '<span aria-hidden="true">⏳</span> Stopping...'
        : isStartingRecording
          ? '<span aria-hidden="true">🎙️</span> Requesting microphone...'
          : recordingActive
            ? '<span aria-hidden="true">⏹️</span> Stop recording'
            : '<span aria-hidden="true">🎙️</span> Start recording';
    const controlsBusy = isSending || recordingActive || isStartingRecording || isStoppingRecording || isTranscribing;
    if (finishButton) finishButton.disabled = controlsBusy || sessionCompleted;
    if (restartButton) restartButton.disabled = controlsBusy;
    if (changeScenarioButton) changeScenarioButton.disabled = controlsBusy;
    if (sendButton) sendButton.disabled = controlsBusy || sessionCompleted;
  }

  function clearRecordingTimer() {
    if (recordingTimer) {
      window.clearInterval(recordingTimer);
      recordingTimer = null;
    }
  }

  function stopMediaTracks(stream) {
    if (!stream) return;
    stream.getTracks().forEach((track) => {
      try {
        track.stop();
      } catch (error) {
        console.warn('Could not stop a microphone track.', error);
      }
    });
  }

  function releaseMicrophoneStream() {
    stopMediaTracks(microphoneStream);
    microphoneStream = null;
  }

  function formatRecordingTime(seconds) {
    return `00:${String(seconds).padStart(2, '0')}`;
  }

  function stopRecording(statusMessage = 'Recording stopped. Preparing transcription…') {
    if (recordingMode === 'media' && mediaRecorder) {
      clearRecordingTimer();
      recordingActive = false;
      isStoppingRecording = true;
      updateMicrophoneButton();
      setVoiceStatus(statusMessage);
      try {
        if (mediaRecorder.state === 'recording') {
          mediaRecorder.stop();
        } else {
          isStoppingRecording = false;
          updateMicrophoneButton();
        }
      } catch (error) {
        console.error('Could not stop the audio recording cleanly.', error);
        mediaRecorder = null;
        recordingMode = '';
        recordingActive = false;
        isStoppingRecording = false;
        recordingChunks = [];
        releaseMicrophoneStream();
        updateMicrophoneButton();
        setVoiceStatus('The recording could not be completed. You can try again or type your reply.', 'error');
      }
      return;
    }

    if (recordingMode === 'speech-recognition' && recognition && recordingActive) {
      try {
        recognition.stop();
      } catch (error) {
        console.error('Could not stop browser speech recognition cleanly.', error);
        const activeRecognition = recognition;
        recognition = null;
        recordingMode = '';
        recordingActive = false;
        isStoppingRecording = false;
        if (activeRecognition) {
          activeRecognition.onstart = null;
          activeRecognition.onresult = null;
          activeRecognition.onerror = null;
          activeRecognition.onend = null;
        }
        updateMicrophoneButton();
        setVoiceStatus('Voice input stopped. You can try again or type your reply.', 'error');
      }
    }
  }

  function startSpeechRecognition() {
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) {
      setVoiceStatus('Browser speech recognition is not available. You can still type your reply.', 'error');
      return;
    }

    const speechRecognition = new Recognition();
    const initialText = input.value.trim();
    let finalTranscript = '';
    let recognitionError = '';
    speechRecognition.lang = languageSelect?.value || 'en-US';
    speechRecognition.continuous = true;
    speechRecognition.interimResults = true;
    speechRecognition.maxAlternatives = 1;
    recognition = speechRecognition;
    recordingMode = 'speech-recognition';
    recordingActive = true;
    updateMicrophoneButton();

    speechRecognition.onstart = () => {
      recordingActive = true;
      updateMicrophoneButton();
      setVoiceStatus('Recording… Speak clearly in English. Select Stop recording when you are done.', 'recording');
    };
    speechRecognition.onresult = (event) => {
      let interimTranscript = '';
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const result = event.results[index];
        if (result.isFinal) {
          finalTranscript += `${result[0].transcript} `;
        } else {
          interimTranscript += result[0].transcript;
        }
      }
      input.value = [initialText, finalTranscript.trim(), interimTranscript.trim()].filter(Boolean).join(' ');
    };
    speechRecognition.onerror = (event) => {
      const errors = {
        'not-allowed': 'Microphone access was denied. Allow microphone access in your browser, or type your reply instead.',
        'service-not-allowed': 'The browser speech service is unavailable. You can still type your reply.',
        'audio-capture': 'No microphone was found. Connect a microphone, or type your reply instead.',
        network: 'Voice recognition needs a network connection. You can still type your reply.',
        'no-speech': 'No speech was detected. Try again or type your reply.'
      };
      recognitionError = errors[event.error] || 'Voice input stopped unexpectedly. You can still type your reply.';
      setVoiceStatus(recognitionError, 'error');
    };
    speechRecognition.onend = () => {
      const wasRecording = recordingActive;
      recordingActive = false;
      recordingMode = '';
      if (recognition === speechRecognition) recognition = null;
      updateMicrophoneButton();
      if (!recognitionError && wasRecording) {
        setVoiceStatus('Recording stopped. Review your transcript, then send it when you are ready.');
      }
    };

    try {
      speechRecognition.start();
    } catch (error) {
      recognition = null;
      recordingActive = false;
      recordingMode = '';
      updateMicrophoneButton();
      console.error('Could not start browser speech recognition.', error);
      setVoiceStatus('Could not start voice input. Check microphone permissions, or type your reply instead.', 'error');
    }
  }

  function fallBackToSpeechRecognition(reason) {
    if (supportsSpeechRecognition) {
      setVoiceStatus(`${reason} Falling back to browser speech recognition.`);
      startSpeechRecognition();
      return;
    }
    setVoiceStatus(`${reason} You can still type your reply.`, 'error');
  }

  function normalizeRecordingMimeType(mimeType) {
    const baseMimeType = String(mimeType || '').split(';')[0].trim().toLowerCase();
    return ['audio/webm', 'audio/mp4', 'audio/ogg', 'audio/wav'].includes(baseMimeType)
      ? baseMimeType
      : '';
  }

  function arrayBufferToBase64(arrayBuffer) {
    const bytes = new Uint8Array(arrayBuffer);
    const chunkSize = 0x8000;
    let binary = '';
    for (let offset = 0; offset < bytes.length; offset += chunkSize) {
      binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
    }
    return btoa(binary);
  }

  async function transcribeRecording(blob, fallbackMimeType) {
    const mimeType = normalizeRecordingMimeType(blob.type || fallbackMimeType);
    if (!mimeType) {
      setVoiceStatus('This recording format is not supported. Try browser speech recognition or type your reply.', 'error');
      return;
    }
    if (!blob.size) {
      setVoiceStatus('No audio was captured. Try recording again or type your reply.', 'error');
      return;
    }
    if (blob.size > Math.floor(maxAudioBase64Length / 4) * 3) {
      setVoiceStatus('This recording is too large to transcribe. Keep it under 60 seconds or type your reply.', 'error');
      return;
    }

    isTranscribing = true;
    updateMicrophoneButton();
    if (finishButton) finishButton.disabled = true;
    if (restartButton) restartButton.disabled = true;
    if (changeScenarioButton) changeScenarioButton.disabled = true;
    setVoiceStatus('Transcribing… Please wait.');

    try {
      const audioBase64 = arrayBufferToBase64(await blob.arrayBuffer());
      if (audioBase64.length > maxAudioBase64Length) {
        throw new Error('This recording is too large to transcribe. Keep it under 60 seconds or type your reply.');
      }
      if (typeof window.transcribeAudio !== 'function') {
        throw new Error('Audio transcription is not available right now. You can use browser speech recognition or type your reply.');
      }
      const result = await window.transcribeAudio({
        audioBase64,
        mimeType,
        language: languageSelect?.value || 'en-US'
      });
      const text = String(result.text || '').trim();
      if (!text) throw new Error('No speech was detected. Try recording again or type your reply.');

      const existingText = input.value;
      const separator = existingText && !/\s$/.test(existingText) ? ' ' : '';
      input.value = `${existingText}${separator}${text}`;
      const provider = result.provider === 'groq' ? 'Groq Whisper' : 'Cloudflare Workers AI';
      setVoiceStatus(`${provider} transcription is ready. Review or edit it before sending.`);
      input.focus();
    } catch (error) {
      console.error('Could not transcribe the audio recording.', error);
      setVoiceStatus(error.message || 'Transcription failed. You can try again or type your reply.', 'error');
    } finally {
      isTranscribing = false;
      updateMicrophoneButton();
      if (finishButton) finishButton.disabled = sessionCompleted;
      if (restartButton) restartButton.disabled = false;
      if (changeScenarioButton) changeScenarioButton.disabled = false;
    }
  }

  async function startMediaRecording() {
    cancelPendingRecordingStart = false;
    isStartingRecording = true;
    updateMicrophoneButton();
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (error) {
      isStartingRecording = false;
      updateMicrophoneButton();
      if (cancelPendingRecordingStart || !currentScenario || sessionCompleted) return;
      console.warn('Could not access the microphone for audio transcription.', error);
      const reason = error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError'
        ? 'Microphone access was denied.'
        : 'Microphone access is unavailable.';
      fallBackToSpeechRecognition(reason);
      return;
    }

    if (cancelPendingRecordingStart || !currentScenario || sessionCompleted) {
      isStartingRecording = false;
      stopMediaTracks(stream);
      updateMicrophoneButton();
      return;
    }

    const candidateMimeTypes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'];
    let mimeType = '';
    try {
      mimeType = typeof window.MediaRecorder.isTypeSupported === 'function'
        ? candidateMimeTypes.find((candidate) => window.MediaRecorder.isTypeSupported(candidate))
        : '';
    } catch (error) {
      console.error('Could not determine a supported audio format.', error);
    }
    if (!mimeType) {
      isStartingRecording = false;
      stopMediaTracks(stream);
      updateMicrophoneButton();
      fallBackToSpeechRecognition('This browser cannot record a supported audio format.');
      return;
    }

    let recorder;
    try {
      recorder = new window.MediaRecorder(stream, { mimeType });
    } catch (error) {
      isStartingRecording = false;
      stopMediaTracks(stream);
      updateMicrophoneButton();
      console.error('Could not create a MediaRecorder.', error);
      fallBackToSpeechRecognition('Audio recording could not be started.');
      return;
    }

    microphoneStream = stream;
    mediaRecorder = recorder;
    recordingChunks = [];
    recordingMode = 'media';
    recordingActive = true;
    isStartingRecording = false;
    updateMicrophoneButton();
    const startedAt = Date.now();
    let recordingFailed = false;

    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size) recordingChunks.push(event.data);
    };
    recorder.onerror = (event) => {
      recordingFailed = true;
      console.error('MediaRecorder failed while recording audio.', event.error || event);
      if (recorder.state === 'recording') {
        stopRecording('Recording failed. Releasing the microphone…');
      } else {
        clearRecordingTimer();
        mediaRecorder = null;
        recordingMode = '';
        recordingActive = false;
        isStoppingRecording = false;
        recordingChunks = [];
        releaseMicrophoneStream();
        updateMicrophoneButton();
        setVoiceStatus('Recording failed. You can try again or type your reply.', 'error');
      }
    };
    recorder.onstop = () => {
      const chunks = recordingChunks;
      recordingChunks = [];
      mediaRecorder = null;
      recordingMode = '';
      recordingActive = false;
      isStoppingRecording = false;
      clearRecordingTimer();
      updateMicrophoneButton();
      releaseMicrophoneStream();
      if (recordingFailed) {
        setVoiceStatus('Recording failed. You can try again or type your reply.', 'error');
        return;
      }
      if (cancelPendingRecordingStart) {
        cancelPendingRecordingStart = false;
        setVoiceStatus('Recording cancelled.');
        return;
      }
      void transcribeRecording(new Blob(chunks, { type: recorder.mimeType || mimeType }), mimeType);
    };

    try {
      recorder.start(250);
      updateMicrophoneButton();
      setVoiceStatus(`Recording ${formatRecordingTime(0)} / 01:00. Select Stop recording when you are done.`, 'recording');
      recordingTimer = window.setInterval(() => {
        const elapsed = Math.floor((Date.now() - startedAt) / 1000);
        if (elapsed >= 60) {
          stopRecording('60-second limit reached. Preparing transcription…');
          return;
        }
        setVoiceStatus(`Recording ${formatRecordingTime(elapsed)} / 01:00. Select Stop recording when you are done.`, 'recording');
      }, 250);
    } catch (error) {
      console.error('Could not start MediaRecorder.', error);
      mediaRecorder = null;
      recordingMode = '';
      recordingActive = false;
      isStartingRecording = false;
      isStoppingRecording = false;
      clearRecordingTimer();
      releaseMicrophoneStream();
      updateMicrophoneButton();
      fallBackToSpeechRecognition('Audio recording could not be started.');
    }
  }

  function startRecording() {
    if (supportsMediaRecorder) {
      void startMediaRecording();
    } else {
      fallBackToSpeechRecognition('Audio transcription is not supported in this browser.');
    }
  }

  function formatDuration(seconds) {
    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = seconds % 60;
    return minutes ? `${minutes} min ${remainingSeconds} sec` : `${remainingSeconds} sec`;
  }

  function saveCompletedSession() {
    const finishedAt = new Date();
    const wordsSpoken = learnerReplies
      .join(' ')
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .length;
    const session = {
      id: `${finishedAt.getTime()}-${Math.random().toString(36).slice(2, 8)}`,
      scenarioId: currentScenario.id,
      scenarioName: currentScenario.name,
      level: currentScenario.level,
      startedAt: sessionStartedAt,
      finishedAt: finishedAt.toISOString(),
      turns: learnerReplies.length,
      wordsSpoken,
      durationSeconds: Math.max(
        learnerReplies.length ? 1 : 0,
        Math.round((finishedAt.getTime() - Date.parse(sessionStartedAt)) / 1000)
      )
    };
    let sessionSaved = false;
    let topicStatsSaved = false;

    if (learnerReplies.length) {
      try {
        const sessions = [...readSavedSessions(), session].slice(-50);
        localStorage.setItem(sessionsStorageKey, JSON.stringify(sessions));
        sessionSaved = true;
        window.dispatchEvent(new CustomEvent('learning-progress-updated'));
      } catch (error) {
        console.error('Could not save Speaking session progress.', error);
      }

      try {
        if (typeof window.recordTopicPractice === 'function') {
          window.recordTopicPractice(currentScenario.name, 1, 1, 'speaking', currentScenario.id);
          topicStatsSaved = true;
        }
      } catch (error) {
        console.error('Could not update Speaking topic statistics.', error);
      }
    }

    if (summaryDetails) {
      summaryDetails.replaceChildren();
      [
        `Scenario: ${session.scenarioName} (${session.level})`,
        `Your replies: ${session.turns}`,
        `Words spoken: ${session.wordsSpoken}`,
        `Practice time: ${formatDuration(session.durationSeconds)}`
      ].forEach((detail) => {
        const item = document.createElement('p');
        item.textContent = detail;
        summaryDetails.appendChild(item);
      });
    }
    if (summaryNote) {
      summaryNote.textContent = learnerReplies.length
        ? sessionSaved && topicStatsSaved
          ? 'Your practice was saved on this device and will sync to your account when you are signed in.'
          : 'Your session summary is ready, but some progress could not be saved. You can keep practising.'
        : 'You can start a conversation whenever you are ready. No practice session was recorded yet.';
    }
    if (summary) summary.classList.remove('hidden');
    if (finishButton) finishButton.disabled = true;
    input.disabled = true;
    if (sendButton) sendButton.disabled = true;
    setVoiceStatus('Session finished. Start another conversation whenever you are ready.');
  }

  function finishSession() {
    if (!currentScenario || sessionCompleted) return;
    if (recordingActive || isStartingRecording || isStoppingRecording || isTranscribing || isSending) return;
    cancelSpeechPlayback();
    sessionCompleted = true;
    saveCompletedSession();
  }

  function startScenario(scenario) {
    if (recordingActive || isStartingRecording || isStoppingRecording || isTranscribing || isSending) return;
    cancelSpeechPlayback();
    currentScenario = scenario;
    conversationHistory = [];
    learnerReplies = [];
    sessionStartedAt = new Date().toISOString();
    sessionCompleted = false;
    isSending = false;
    scenarioTitle.textContent = scenario.name;
    scenarioDescription.textContent = `${scenario.description} Level: ${scenario.level}.`;
    transcript.replaceChildren();
    if (summary) summary.classList.add('hidden');
    input.disabled = false;
    scenarioPicker.classList.add('hidden');
    practiceView.classList.remove('hidden');
    updateMicrophoneButton();
    addTranscriptMessage('lumo', scenario.opening);
    setReadyVoiceStatus();
    input.focus();
  }

  function showScenarioPicker() {
    if (recordingActive || isStartingRecording || isStoppingRecording || isTranscribing || isSending) return;
    if (currentScenario && !sessionCompleted && learnerReplies.length) finishSession();
    cancelSpeechPlayback();
    practiceView.classList.add('hidden');
    scenarioPicker.classList.remove('hidden');
    currentScenario = null;
  }

  scenarioGrid.addEventListener('click', (event) => {
    const button = event.target.closest('[data-speaking-scenario]');
    if (!button) return;
    const scenario = scenarios.find((item) => item.id === button.dataset.speakingScenario);
    if (scenario) startScenario(scenario);
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const userText = input.value.trim();
    if (!userText || !currentScenario || sessionCompleted || isSending) return;
    if (recordingActive || isStartingRecording || isStoppingRecording || isTranscribing) {
      setVoiceStatus('Stop recording and wait for transcription before sending your reply.');
      return;
    }

    const submittedMessage = addTranscriptMessage('learner', userText);
    isSending = true;
    updateMicrophoneButton();
    input.disabled = true;
    setVoiceStatus('Lumo is thinking…');

    try {
      if (typeof window.getSpeakingReply !== 'function') {
        throw new Error('Speaking practice is not available right now. Please refresh the page and try again.');
      }
      const reply = await window.getSpeakingReply(currentScenario.prompt, userText, conversationHistory);
      const cleanReply = sanitizeReply(reply);
      input.value = '';
      learnerReplies.push(userText);
      conversationHistory.push(
        { role: 'user', parts: [{ text: userText }] },
        { role: 'model', parts: [{ text: cleanReply }] }
      );
      conversationHistory = conversationHistory.slice(-10);
      addTranscriptMessage('lumo', cleanReply);
      setReadyVoiceStatus();
    } catch (error) {
      submittedMessage.remove();
      input.value = userText;
      addNotice(error.message || 'The AI service is unavailable. Please try again.', true);
      setVoiceStatus(error.message || 'The AI service is unavailable. Please try again.', 'error');
    } finally {
      isSending = false;
      input.disabled = sessionCompleted;
      updateMicrophoneButton();
      if (!sessionCompleted) input.focus();
    }
  });

  finishButton?.addEventListener('click', finishSession);
  restartButton?.addEventListener('click', () => {
    if (!currentScenario) return;
    if (learnerReplies.length && !sessionCompleted) finishSession();
    startScenario(currentScenario);
  });
  changeScenarioButton?.addEventListener('click', showScenarioPicker);
  summaryRestartButton?.addEventListener('click', () => {
    if (currentScenario) startScenario(currentScenario);
  });
  summaryChangeButton?.addEventListener('click', showScenarioPicker);
  microphoneButton?.addEventListener('click', () => {
    if (recordingActive) {
      stopRecording();
    } else {
      startRecording();
    }
  });
  document.querySelector('#speaking-section .back-to-menu-btn')?.addEventListener('click', () => {
    cancelPendingRecordingStart = true;
    stopRecording();
    cancelSpeechPlayback();
  });

  renderScenarioCards();
  setReadyVoiceStatus();
});
