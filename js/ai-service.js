/**
 * TalkOnEnglish - Gemini AI helper.
 */

(function setupAIService() {
  const proxyEndpoint = 'https://lumo.simajbar65.workers.dev';
  const unavailableMessage = 'The AI service is temporarily unavailable. Please check your connection and try again.';
  const overloadMessage = 'Сервер ИИ временно перегружен. Попробуйте нажать кнопку еще раз через несколько секунд.';
  const maxChatHistoryMessages = 20;
  const lumoSystemInstruction = {
    parts: [{
      text: `You are Lumo, a thoughtful, natural, and encouraging English tutor on TalkOnEnglish.

The platform currently has Vocabulary, Grammar, Reading, Listening, Speaking, Tests, Analytics, an AI chat, and a writing review tool. In Speaking practice, continue the selected role-play naturally and invite the learner to respond.

For questions about TalkOnEnglish or how to navigate it, answer the question directly and accurately in the language the user used. Do not add unsolicited grammar corrections or analyze the wording of a website question.

For general conversation and English questions, respond naturally in the user's language. Explain English rules or word differences in Russian when asked in Russian, with clear English examples. When the user is practicing in English, continue in English. Correct English only when an error interferes with meaning or the user asks for corrections. Do not criticize Russian slang, borrowed English words, or natural code-switching in Russian.

Treat this as an ongoing conversation: remember the preceding turns, refer to them when relevant, and do not greet the user again in the middle of a conversation. Be warm, clear, and concise rather than sounding like a scripted bot.

Use plain, readable text only. Do not output raw Markdown or LaTeX markers such as ###, **, *, >, backticks, $...$, or \\rightarrow. Use ordinary line breaks, numbered items (1., 2.), simple hyphen bullets (-), and -> for arrows.`
    }]
  };
  let chatHistory = [];

  function sanitizeLumoText(value) {
    return String(value || '')
      .replace(/\r\n?/g, '\n')
      .replace(/\$\s*\\rightarrow\s*\$/g, '->')
      .replace(/\\(?:rightarrow|to)\b/g, '->')
      .replace(/\$\s*->\s*\$/g, '->')
      .replace(/\$([^$\n]*)\$/g, '$1')
      .replace(/^[ \t]{0,3}#{1,6}[ \t]*/gm, '')
      .replace(/^[ \t]*\*[ \t]+/gm, '- ')
      .replace(/\*\*([^*\n]+)\*\*/g, '$1')
      .replace(/\*([^*\n]+)\*/g, '$1')
      .replace(/\*+/g, '')
      .replace(/_{1,2}([^_\n]+)_{1,2}/g, '$1')
      .replace(/`+/g, '')
      .replace(/^[ \t]*>+[ \t]?/gm, '')
      .replace(/\n[\t ]*\n(?:[\t ]*\n)+/g, '\n\n')
      .trim();
  }
  window.sanitizeLumoText = sanitizeLumoText;

  function limitChatHistory(contents) {
    const history = contents.slice(-maxChatHistoryMessages);
    while (history[0]?.role === 'model') history.shift();
    return history;
  }

  async function requestGemini(contents, systemInstruction, mode = 'chat') {
    const requestBody = { contents };
    if (systemInstruction) requestBody.systemInstruction = systemInstruction;

    async function requestModel(model) {
      const body = { model, mode, payload: requestBody };
      let last503 = false;

      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          const response = await fetch(proxyEndpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
          });

          if (response.status === 503) {
            last503 = true;
            await response.text();
            console.warn(`Gemini service unavailable; retry ${attempt + 1}/3 for ${model}.`);
            if (attempt < 2) {
              await new Promise((resolve) => setTimeout(resolve, 1000 * (2 ** attempt)));
              continue;
            }
            break;
          }

          if (response.status === 404) {
            await response.text();
            console.warn(`Gemini model ${model} is unavailable.`);
            return null;
          }

          if (!response.ok) {
            const responseText = await response.text();
            let responseJson;
            try {
              responseJson = responseText ? JSON.parse(responseText) : {};
            } catch (parseError) {
              responseJson = { raw: responseText || 'Empty response body' };
            }
            const errorBody = responseJson && typeof responseJson === 'object' ? responseJson : {};
            const message = errorBody.error?.message || errorBody.message || errorBody.raw;
            if (response.status === 429) {
              const error = new Error(message || overloadMessage);
              error.userFacing = true;
              throw error;
            }
            if (response.status === 400) {
              const error = new Error(message || 'The AI could not process this request. Please shorten the text and try again.');
              error.userFacing = true;
              throw error;
            }
            if (response.status === 403) {
              const error = new Error(message || 'The AI service rejected this source. Open TalkOnEnglish from its approved site.');
              error.userFacing = true;
              throw error;
            }
            console.error(`AI service returned HTTP ${response.status}.`);
            const error = new Error(message || unavailableMessage);
            error.userFacing = true;
            throw error;
          }

          const responseData = await response.json();
          const text = responseData?.candidates?.[0]?.content?.parts?.[0]?.text;
          if (!text) {
            console.error('AI response did not contain text content.');
            throw new Error('No text content found in response');
          }
          return sanitizeLumoText(text);
        } catch (error) {
          if (error.userFacing || error.message === 'No text content found in response') {
            throw error;
          }
          if (!last503) {
            console.error(`AI API request failed for ${model}.`);
            throw new Error(unavailableMessage);
          }
        }
      }

      return null;
    }

    for (const model of ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-3-flash']) {
      const result = await requestModel(model);
      if (result) return result;
    }
    throw new Error(overloadMessage);
  }

  async function askGemini(prompt) {
    return requestGemini([{
      role: 'user',
      parts: [{ text: prompt }]
    }]);
  }

  async function analyzeWriting(userText) {
    return requestGemini([{
      role: 'user',
      parts: [{ text: userText }]
    }], null, 'grade_writing');
  }

  async function transcribeAudio({ audioBase64, mimeType, language = 'en-US' } = {}) {
    const allowedMimeTypes = ['audio/webm', 'audio/mp4', 'audio/ogg', 'audio/wav'];
    if (typeof audioBase64 !== 'string' || !audioBase64.length || audioBase64.length > 2_500_000) {
      throw new Error('The audio recording is empty or exceeds the 2.5 MB limit.');
    }
    if (!allowedMimeTypes.includes(mimeType)) {
      throw new Error('This audio format is not supported. Try recording again or type your reply.');
    }
    if (!['en-US', 'en-GB'].includes(language)) {
      throw new Error('Choose English (US) or English (UK) before recording.');
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20_000);
    let response;
    try {
      response = await fetch(proxyEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'transcribe_audio',
          audio: audioBase64,
          mimeType,
          language
        }),
        signal: controller.signal
      });
    } catch (error) {
      console.error('Audio transcription request failed.', error);
      throw new Error(unavailableMessage);
    } finally {
      clearTimeout(timeout);
    }

    if (!response.ok) {
      const responseText = await response.text();
      let responseJson;
      try {
        responseJson = responseText ? JSON.parse(responseText) : {};
      } catch (parseError) {
        responseJson = {};
      }
      const message = responseJson?.error?.message || responseJson?.message
        || (response.status === 429 ? overloadMessage : unavailableMessage);
      const error = new Error(message);
      error.userFacing = true;
      throw error;
    }

    let result;
    try {
      result = await response.json();
    } catch (error) {
      console.error('Audio transcription response was not valid JSON.', error);
      throw new Error('The transcription service returned an invalid response.');
    }
    if (typeof result?.text !== 'string' || !result.text.trim()
      || !['groq', 'cloudflare'].includes(result.provider)) {
      console.error('Audio transcription response did not contain a valid transcript.');
      throw new Error('No transcription text was found. Please try recording again.');
    }
    return { text: result.text.trim(), provider: result.provider };
  }

  function formatWeakTopicsContext(weakTopics) {
    if (!Array.isArray(weakTopics) || !weakTopics.length) return '';
    const lines = weakTopics.slice(0, 3).map((topic) => {
      if (!topic || typeof topic !== 'object') return '';
      const name = String(topic.name || '').replace(/\s+/g, ' ').trim().slice(0, 80);
      if (!name) return '';
      const category = String(topic.category || 'general')
        .replace(/[^a-zA-Z0-9_-]/g, '').toLowerCase().slice(0, 24) || 'general';
      const attempts = Math.max(0, Math.floor(Number(topic.attempts) || 0));
      const errors = Math.min(attempts, Math.max(0, Math.floor(Number(topic.errors) || 0)));
      const accuracy = Math.min(100, Math.max(0, Math.round(Number(topic.accuracy) || 0)));
      const mistakes = attempts > 0
        ? `; ${errors} mistake${errors === 1 ? '' : 's'} in ${attempts} answers`
        : '';
      return `- ${category}: ${name} (${accuracy}% accuracy${mistakes})`;
    }).filter(Boolean);
    if (!lines.length) return '';
    return `\nLearner weak topics from practice (use only when relevant; offer one short optional practice for a listed topic; do not invent other weak areas):\n${lines.join('\n')}`;
  }

  async function sendChatMessage(userMessage) {
    const userTurn = {
      role: 'user',
      parts: [{ text: userMessage }]
    };
    const requestHistory = limitChatHistory([...chatHistory, userTurn]);
    const weakTopics = typeof window.getWeakTopics === 'function' ? window.getWeakTopics(3) : [];
    const focusContext = formatWeakTopicsContext(weakTopics);
    const chatInstruction = focusContext ? { parts: [{ text: `${lumoSystemInstruction.parts[0].text}${focusContext}` }] } : lumoSystemInstruction;
    const reply = await requestGemini(requestHistory, chatInstruction, 'chat');
    chatHistory = limitChatHistory([...requestHistory, {
      role: 'model',
      parts: [{ text: reply }]
    }]);
    return reply;
  }

  async function getSpeakingReply(scenario, userMessage, history = []) {
    if (!String(userMessage || '').trim()) {
      throw new Error('Write a reply before starting the speaking practice.');
    }
    const conversation = Array.isArray(history)
      ? history.filter((turn) => turn && ['user', 'model'].includes(turn.role) && Array.isArray(turn.parts)).slice(-10)
      : [];
    conversation.push({
      role: 'user',
      parts: [{ text: `Scenario: ${String(scenario || 'Everyday English conversation')}\nLearner: ${String(userMessage || '')}` }]
    });
    return requestGemini(conversation, null, 'speaking_reply');
  }

  function escapeHtml(value) {
    return String(value)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#039;');
  }

  function attachExplainButton(container, question, wrongAnswer, correctAnswer, passageText = '') {
    if (!container || typeof window.askGemini !== 'function') return;
    const slot = document.createElement('div');
    slot.className = 'ai-explanation-slot';
    slot.innerHTML = '<button class="ai-explain-btn" type="button">💡 Explain with AI</button>';
    container.appendChild(slot);

    slot.querySelector('.ai-explain-btn').addEventListener('click', async (event) => {
      const button = event.currentTarget;
      button.disabled = true;
      button.innerHTML = '<span class="ai-spinner" aria-hidden="true"></span> Thinking...';
      const prompt = passageText
        ? `Context Passage: ${passageText}\nQuestion: ${question}\nUser selected: ${wrongAnswer}\nCorrect answer: ${correctAnswer}\n\nTask: Briefly explain in 2 short sentences why ${wrongAnswer} is incorrect based on the passage, and quote/point to the evidence in the passage that supports ${correctAnswer}.`
        : `You are a helpful English teacher. Explain briefly in 2 short sentences why answering '${wrongAnswer}' to '${question}' is wrong and why '${correctAnswer}' is right.`;
      try {
        const explanation = await window.askGemini(prompt);
        slot.innerHTML = `<div class="ai-explanation-card"><strong>💡 AI explanation</strong><p>${escapeHtml(explanation).replaceAll('\n', '<br>')}</p></div>`;
        requestAnimationFrame(() => {
          const explanationCard = slot.querySelector('.ai-explanation-card');
          if (explanationCard) explanationCard.style.height = 'auto';
        });
      } catch (error) {
        slot.innerHTML = `<div class="ai-explanation-card ai-explanation-error"><strong>AI explanation unavailable</strong><p>${escapeHtml(error.message)}</p></div>`;
      }
    });
  }

  window.askGemini = askGemini;
  window.analyzeWriting = analyzeWriting;
  window.transcribeAudio = transcribeAudio;
  window.sendChatMessage = sendChatMessage;
  window.getSpeakingReply = getSpeakingReply;
  window.attachExplainButton = attachExplainButton;
}());
