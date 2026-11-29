export {
  AIServiceError,
  callGeminiJsonWithFallback,
  parseCleanJson,
  type GeminiJsonCallOptions,
  type GeminiJsonCallResult,
} from "./client";

export {
  buildComplaintPrompt,
  generateStructuredComplaint,
  mergeComplaintUpdates,
  sanitizeComplaintTextForAI,
} from "./complaint-extraction";

export {
  buildAssistantConversationPrompt,
  mergeAssistantExtraction,
  runConversationalAssistantTurn,
} from "./conversation";

export {
  cloneAssistantDraft,
  createEmptyAssistantDraft,
  getNextMissingLocationField,
  hasCoreComplaintDetails,
  isFieldMissing,
  REQUIRED_LOCATION_ORDER,
} from "./conversation-state";

export {
  cleanExtractedValue,
  LOCATION_KEYS,
  mergeLocationUpdates,
  type LocationKey,
} from "./location-extraction";

export {
  getGeminiTtsCooldownRemainingSeconds,
  parseRetryDelayMs,
  parseSampleRateFromMime,
  pcm16ToWavBuffer,
  resetTtsServerStateForTests,
  synthesizeSpeechWithGemini,
} from "./tts";
