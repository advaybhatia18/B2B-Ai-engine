import { GoogleGenAI } from '@google/genai';

const DEFAULT_MODEL = process.env.LLM_MODEL || 'gemini-2.5-flash';
let genAiClient = null;

/**
 * Returns whether an LLM API key is configured.
 */
export function isLlmConfigured() {
  return Boolean(process.env.LLM_API_KEY);
}

function getGenAI() {
  if (!isLlmConfigured()) {
    const err = new Error('LLM is not configured. Set LLM_API_KEY in backend/.env.');
    err.statusCode = 503;
    throw err;
  }
  if (!genAiClient) {
    genAiClient = new GoogleGenAI({ apiKey: process.env.LLM_API_KEY });
  }
  return genAiClient;
}

/**
 * Extracts and parses a JSON object from an LLM response string, stripping optional markdown fences.
 */
function parseJsonResponse(rawText) {
  if (!rawText || typeof rawText !== 'string') {
    throw new Error('Empty response received from LLM.');
  }

  const trimmed = rawText.trim();
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  const candidate = fencedMatch ? fencedMatch[1].trim() : trimmed;

  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start !== -1 && end > start) {
      return JSON.parse(candidate.slice(start, end + 1));
    }
    throw new Error('LLM did not return valid JSON.');
  }
}

async function generateJson(prompt, { temperature = 0.75 } = {}) {
  const ai = getGenAI();
  const model = process.env.LLM_MODEL || DEFAULT_MODEL;

  const response = await ai.models.generateContent({
    model,
    contents: prompt,
    config: {
      responseMimeType: 'application/json',
      temperature,
    },
  });

  return parseJsonResponse(response.text);
}

const PLATFORM_STYLE_GUIDES = {
  linkedin:
    'Professional yet conversational LinkedIn DM. Concise (2-4 short sentences), zero corporate jargon, no emojis overload.',
  instagram:
    'Casual, warm Instagram DM. Short punchy lines, friendly creator/founder tone, natural phrasing.',
  x: 'Crisp X (Twitter) DM. Ultra-concise (under 60 words), direct, peer-to-peer founder energy.',
  email:
    'Clean B2B cold email body (plus optional short subject line if helpful, or body only). Scannable, low-friction CTA.',
};

/**
 * Generates a custom 1-line icebreaker and subtly rewrites the base pitch for anti-spam uniqueness.
 */
export async function generatePersonalizedPitch({
  basePitch,
  prospectName,
  platform,
  bioContext,
}) {
  const styleGuide = PLATFORM_STYLE_GUIDES[platform] || PLATFORM_STYLE_GUIDES.linkedin;

  const prompt = `You are an elite B2B outbound copywriter who writes human, anti-spam cold outreach messages.

Prospect Name: ${prospectName}
Platform: ${platform}
Style Guide: ${styleGuide}
Prospect Bio / Context: ${bioContext || 'Not provided — keep the hook natural and relevant to their role.'}
Base Pitch Template:
"""
${basePitch}
"""

Task:
1. Write a specific, genuine 1-line icebreaker hook referencing the prospect's name and bio/context (never generic like "Hope you're doing well" or "I came across your profile").
2. Subtly paraphrase and adapt the base pitch so the wording, sentence rhythm, and structure feel freshly written (anti-spam variation) while keeping the core value proposition and offer intact.
3. Combine them smoothly into "personalized_pitch" ready to copy and send.

Return strict JSON with this exact shape:
{
  "icebreaker_hook": "string",
  "personalized_pitch": "string"
}`;

  const result = await generateJson(prompt, { temperature: 0.85 });

  if (!result?.personalized_pitch) {
    throw new Error('LLM response missing personalized_pitch field.');
  }

  return {
    icebreaker_hook: String(result.icebreaker_hook || '').trim(),
    personalized_pitch: String(result.personalized_pitch).trim(),
  };
}

/**
 * Classifies prospect reply sentiment and produces 3 distinct next-step reply strategies + voice-note scripts.
 */
export async function analyzeReplyAndSuggest({
  prospectName,
  platform,
  bioContext,
  replyText,
  history = [],
}) {
  const formattedHistory = history
    .slice(-8)
    .map((m) => `[${m.direction.toUpperCase()}]: ${m.content}`)
    .join('\n');

  const prompt = `You are a B2B sales co-pilot analyzing an inbound prospect reply and drafting tactical next-step responses.

Prospect Name: ${prospectName}
Platform: ${platform}
Prospect Context: ${bioContext || 'N/A'}
Recent Conversation History:
${formattedHistory || '(No prior logged messages)'}

Latest Inbound Reply from ${prospectName}:
"""
${replyText}
"""

Task:
1. Classify the prospect's sentiment strictly as one of: "hot", "skeptical", "not_interested".
   - "hot": interested, asking questions, open to chatting, positive signal.
   - "skeptical": hesitant, objecting on timing/budget/proof, needs reassurance.
   - "not_interested": explicit decline, unsubscribe, or hard pass.
2. Write a brief 1-sentence tactical readout ("analysis") explaining why.
3. Generate 3 distinct next-step reply suggestions tailored to ${platform}:
   - "soft_nudge": Soft Nudge (low-friction rapport builder, zero pressure)
   - "value_drop": Value Drop (insight, mini case study, or proof-driven response)
   - "call_close": Call Close (direct 10-minute discovery call pitch with easy out)
4. For EACH of the 3 suggestions, also write "voice_script": a natural, spoken 15-second voice-note version (~30-42 words, conversational cadence with contractions, no stiff email phrasing).

Return strict JSON with this exact shape:
{
  "sentiment": "hot" | "skeptical" | "not_interested",
  "analysis": "string",
  "suggestions": [
    {
      "id": "soft_nudge",
      "label": "Soft Nudge",
      "description": "Low-friction rapport builder",
      "text": "string",
      "voice_script": "string"
    },
    {
      "id": "value_drop",
      "label": "Value Drop",
      "description": "Insight & proof-driven response",
      "text": "string",
      "voice_script": "string"
    },
    {
      "id": "call_close",
      "label": "Call Close",
      "description": "Direct 10-minute discovery call pitch",
      "text": "string",
      "voice_script": "string"
    }
  ]
}`;

  const result = await generateJson(prompt, { temperature: 0.65 });

  const allowedSentiments = new Set(['hot', 'skeptical', 'not_interested']);
  const sentiment = allowedSentiments.has(result?.sentiment) ? result.sentiment : 'skeptical';
  const suggestions = Array.isArray(result?.suggestions) ? result.suggestions.slice(0, 3) : [];

  if (suggestions.length < 3) {
    throw new Error('LLM did not return 3 reply suggestions.');
  }

  return {
    sentiment,
    analysis: String(result.analysis || '').trim(),
    suggestions: suggestions.map((item, idx) => ({
      id: item.id || ['soft_nudge', 'value_drop', 'call_close'][idx],
      label: item.label || ['Soft Nudge', 'Value Drop', 'Call Close'][idx],
      description: item.description || '',
      text: String(item.text || '').trim(),
      voice_script: String(item.voice_script || '').trim(),
    })),
  };
}

/**
 * Generates a natural, non-pushy follow-up bump draft for a prospect contacted >3 days ago.
 */
export async function generateFollowupDraft({
  prospectName,
  platform,
  bioContext,
  previousPitch,
  daysSinceContact,
}) {
  const prompt = `You are a B2B outbound copywriter creating a polite, non-pushy follow-up bump.

Prospect Name: ${prospectName}
Platform: ${platform}
Days Since Last Contact: ${daysSinceContact}
Prospect Bio / Context: ${bioContext || 'N/A'}
Previous Message Sent:
"""
${previousPitch || 'Initial outreach message'}
"""

Task:
Write a short, zero-guilt follow-up bump (1-3 short sentences, under 45 words). Never say "just checking in", "circling back", or "did you see my last message". Offer an easy out or fresh micro-angle.

Return strict JSON:
{
  "followup_draft": "string"
}`;

  const result = await generateJson(prompt, { temperature: 0.75 });
  return String(result?.followup_draft || '').trim();
}
