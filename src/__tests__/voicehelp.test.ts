import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildComplaintPrompt,
  createEmptyAssistantDraft,
  getGeminiTtsCooldownRemainingSeconds,
  mergeAssistantExtraction,
  parseRetryDelayMs,
  pcm16ToWavBuffer,
  resetTtsServerStateForTests,
  sanitizeComplaintTextForAI,
} from "@/lib/ai/gemini";
import {
  getFormSyncProgress,
  validateComplaintDraftForReview,
} from "@/lib/complaints/form-sync";
import { COMPLAINT_CATEGORIES, SUPPORTED_LANGUAGES } from "@/lib/constants";
import { SlidingWindowRateLimiter } from "@/lib/rate-limit";
import {
  checkVoiceAvailability,
  hasPendingAutoplayPlayback,
  isNeuralTtsInCooldown,
  pauseSpeaking,
  resetSpeechClientStateForTests,
  resumeAutoplayBlockedPlayback,
  resumeSpeaking,
  selectBestVoice,
  speakText,
  splitTextForSpeech,
  stopSpeaking,
} from "@/lib/speech";
import {
  aiComplaintResponseSchema,
  assistantModelOutputSchema,
  assistantTurnInputSchema,
  createComplaintSchema,
  generateComplaintInputSchema,
  ttsInputSchema,
  validatePassword,
} from "@/lib/validators";

// Mock Supabase server context for API route tests
const mockGetAuthContext = vi.fn();
vi.mock("@/lib/supabase/server", () => ({
  getAuthContext: () => mockGetAuthContext(),
}));

describe("VoiceHelp Validators & Constants", () => {
  it("supports all 8 required civic categories", () => {
    expect(COMPLAINT_CATEGORIES).toEqual([
      "Water Supply",
      "Road Damage",
      "Garbage Disposal",
      "Streetlight Problems",
      "Drainage Problems",
      "Electricity Problems",
      "Public Sanitation",
      "Other Civic Issues",
    ]);
  });

  it("supports Tamil, English, Hindi, and Telugu speech locales", () => {
    expect(SUPPORTED_LANGUAGES.map((l) => [l.value, l.locale])).toEqual([
      ["Tamil", "ta-IN"],
      ["English", "en-IN"],
      ["Hindi", "hi-IN"],
      ["Telugu", "te-IN"],
    ]);
  });

  it("validates password strength rules", () => {
    expect(validatePassword("short").valid).toBe(false);
    expect(validatePassword("lowercase123").valid).toBe(false);
    expect(validatePassword("UPPERCASE123").valid).toBe(false);
    expect(validatePassword("NoNumbersHere").valid).toBe(false);
    expect(validatePassword("Citizen@2026").valid).toBe(true);
  });

  it("validates Tamil AI output structure accurately", () => {
    const sample = {
      title: "Drinking Water Supply Problem",
      description:
        "Residents of our street have not received drinking water for the past four days. Kindly investigate the issue and restore the water supply as soon as possible.",
      category: "Water Supply",
      language: "Tamil",
      missing_information: [],
    };
    const parsed = aiComplaintResponseSchema.safeParse(sample);
    expect(parsed.success).toBe(true);
  });

  it("rejects invalid AI category values", () => {
    const invalid = {
      title: "Water Issue",
      description: "No drinking water in our street for four days.",
      category: "Unknown Category",
      language: "Tamil",
      missing_information: [],
    };
    expect(aiComplaintResponseSchema.safeParse(invalid).success).toBe(false);
  });

  it("validates manual complaint submission payload with required location", () => {
    const validPayload = {
      title: "Drinking Water Supply Problem",
      description:
        "Residents of our street have not received drinking water for the past four days.",
      original_text: "எங்கள் தெருவில் நான்கு நாட்களாக குடிநீர் வரவில்லை.",
      category: "Water Supply",
      language: "Tamil",
      location: {
        state: "Tamil Nadu",
        district: "Chennai",
        city: "Chennai",
        locality: "Anna Nagar",
        street: "4th Main Road",
        landmark: "Near Park",
      },
      idempotency_key: "11111111-1111-4111-8111-111111111111",
    };
    expect(createComplaintSchema.safeParse(validPayload).success).toBe(true);

    const missingLocation = {
      ...validPayload,
      location: { ...validPayload.location, street: "" },
    };
    expect(createComplaintSchema.safeParse(missingLocation).success).toBe(false);
  });

  it("validates AI input bounds", () => {
    expect(
      generateComplaintInputSchema.safeParse({
        complaintText: "hi",
        language: "English",
      }).success
    ).toBe(false);
  });
});

describe("AI Privacy & Rate Limiting", () => {
  it("strips emails and phone numbers before sending text to Gemini", () => {
    const raw =
      "Water pipe broken. Contact me at citizen@example.com or +91 9876543210.";
    const sanitized = sanitizeComplaintTextForAI(raw);
    expect(sanitized).not.toContain("citizen@example.com");
    expect(sanitized).not.toContain("9876543210");
    expect(sanitized).toContain("[email redacted]");
    expect(sanitized).toContain("[phone redacted]");
  });

  it("builds prompt containing Tamil example and all categories", () => {
    const prompt = buildComplaintPrompt(
      "எங்கள் தெருவில் நான்கு நாட்களாக குடிநீர் வரவில்லை.",
      "Tamil"
    );
    expect(prompt).toContain("Water Supply");
    expect(prompt).toContain("Public Sanitation");
    expect(prompt).toContain("Tamil");
  });

  it("enforces sliding window request limits", () => {
    const limiter = new SlidingWindowRateLimiter(2, 60_000);
    expect(limiter.check("user-1", 1000).allowed).toBe(true);
    expect(limiter.check("user-1", 2000).allowed).toBe(true);
    const blocked = limiter.check("user-1", 3000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
    // Separate user unaffected
    expect(limiter.check("user-2", 3000).allowed).toBe(true);
  });
});

describe("API Route Authorization, Privacy, and Deduplication", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("blocks unauthenticated AI requests with 401", async () => {
    mockGetAuthContext.mockResolvedValue({
      configured: true,
      missingEnv: [],
      supabase: {},
      user: null,
      profile: null,
      isAdmin: false,
    });

    const { POST } = await import("@/app/api/ai/generate-complaint/route");
    const req = new Request("http://localhost/api/ai/generate-complaint", {
      method: "POST",
      body: JSON.stringify({
        complaintText: "No water supply for 4 days",
        language: "English",
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it("deduplicates repeated complaint submission using idempotency_key", async () => {
    const existingComplaint = {
      id: "c-123",
      tracking_code: "VH-2026-ABC123",
      user_id: "user-1",
      status: "Submitted",
    };

    const maybeSingle = vi.fn().mockResolvedValue({ data: existingComplaint });
    const eq2 = vi.fn(() => ({ maybeSingle }));
    const eq1 = vi.fn(() => ({ eq: eq2 }));
    const select = vi.fn(() => ({ eq: eq1 }));
    const from = vi.fn(() => ({ select }));

    mockGetAuthContext.mockResolvedValue({
      configured: true,
      missingEnv: [],
      supabase: { from },
      user: { id: "user-1", email: "citizen@example.com" },
      profile: { id: "user-1", role: "citizen" },
      isAdmin: false,
    });

    const { POST } = await import("@/app/api/complaints/route");
    const req = new Request("http://localhost/api/complaints", {
      method: "POST",
      body: JSON.stringify({
        title: "Drinking Water Supply Problem",
        description:
          "Residents of our street have not received drinking water for four days.",
        original_text: "எங்கள் தெருவில் நான்கு நாட்களாக குடிநீர் வரவில்லை.",
        category: "Water Supply",
        language: "Tamil",
        location: {
          state: "Tamil Nadu",
          district: "Chennai",
          city: "Chennai",
          locality: "Anna Nagar",
          street: "4th Main Road",
          landmark: "",
        },
        idempotency_key: "11111111-1111-4111-8111-111111111111",
      }),
    });

    const res = await POST(req);
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.deduplicated).toBe(true);
    expect(json.complaint.tracking_code).toBe("VH-2026-ABC123");
  });

  it("prevents ordinary users from accessing another user's private complaint via tracking API", async () => {
    const otherUserComplaint = {
      id: "c-999",
      tracking_code: "VH-2026-SECRET",
      user_id: "other-user",
      status: "Submitted",
    };

    const maybeSingle = vi.fn().mockResolvedValue({ data: otherUserComplaint });
    const eq = vi.fn(() => ({ maybeSingle }));
    const select = vi.fn(() => ({ eq }));
    const from = vi.fn(() => ({ select }));

    mockGetAuthContext.mockResolvedValue({
      configured: true,
      missingEnv: [],
      supabase: { from },
      user: { id: "user-1", email: "citizen@example.com" },
      profile: { id: "user-1", role: "citizen" },
      isAdmin: false,
    });

    const { GET } = await import("@/app/api/complaints/track/route");
    const req = new Request(
      "http://localhost/api/complaints/track?id=VH-2026-SECRET"
    );
    const res = await GET(req);
    expect(res.status).toBe(404);
  });

  it("blocks ordinary users from Admin API endpoints with 403", async () => {
    mockGetAuthContext.mockResolvedValue({
      configured: true,
      missingEnv: [],
      supabase: {},
      user: { id: "user-1", email: "citizen@example.com" },
      profile: { id: "user-1", role: "citizen" },
      isAdmin: false,
    });

    const { GET } = await import("@/app/api/admin/complaints/route");
    const res = await GET(new Request("http://localhost/api/admin/complaints"));
    expect(res.status).toBe(403);

    const { PATCH } = await import("@/app/api/admin/complaints/[id]/route");
    const patchRes = await PATCH(
      new Request("http://localhost/api/admin/complaints/c-123", {
        method: "PATCH",
        body: JSON.stringify({ status: "Resolved", admin_comment: "Done" }),
      }),
      { params: Promise.resolve({ id: "c-123" }) }
    );
    expect(patchRes.status).toBe(403);
  });

  it("allows verified admins to update complaint status via RPC", async () => {
    const updatedRow = {
      id: "c-123",
      tracking_code: "VH-2026-ABC123",
      status: "In Progress",
    };
    const historyRows = [
      { id: "h-1", previous_status: null, new_status: "Submitted" },
      {
        id: "h-2",
        previous_status: "Submitted",
        new_status: "In Progress",
        admin_comment: "Dispatched team",
      },
    ];

    const rpc = vi.fn().mockResolvedValue({ data: updatedRow, error: null });
    const order = vi.fn().mockResolvedValue({ data: historyRows, error: null });
    const eq = vi.fn(() => ({ order }));
    const select = vi.fn(() => ({ eq }));
    const from = vi.fn(() => ({ select }));

    mockGetAuthContext.mockResolvedValue({
      configured: true,
      missingEnv: [],
      supabase: { rpc, from },
      user: { id: "admin-1", email: "admin@voicehelp.local" },
      profile: { id: "admin-1", role: "admin" },
      isAdmin: true,
    });

    const { PATCH } = await import("@/app/api/admin/complaints/[id]/route");
    const res = await PATCH(
      new Request("http://localhost/api/admin/complaints/c-123", {
        method: "PATCH",
        body: JSON.stringify({
          status: "In Progress",
          admin_comment: "Dispatched team",
        }),
      }),
      { params: Promise.resolve({ id: "c-123" }) }
    );

    const json = await res.json();
    expect(res.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("admin_update_complaint_status", {
      p_complaint_id: "c-123",
      p_new_status: "In Progress",
      p_admin_comment: "Dispatched team",
    });
    expect(json.complaint.status).toBe("In Progress");
    expect(json.complaint.history).toHaveLength(2);
  });
});

describe("Conversational Multilingual Voice Assistant", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("supports natural complaint follow-up questions in Tamil before collecting state and district one at a time", () => {
    const emptyDraft = {
      title: "",
      description: "",
      category: "" as const,
      original_text: "",
      location: {
        state: "",
        district: "",
        city: "",
        locality: "",
        street: "",
        landmark: "",
      },
    };

    // Turn 1: Initial broad Tamil road complaint -> asks follow-up 1
    const turn1 = mergeAssistantExtraction({
      language: "Tamil",
      userMessage: "எங்கள் பகுதியில் சாலை மிகவும் மோசமாக உள்ளது.",
      currentDraft: emptyDraft,
      extracted: assistantModelOutputSchema.parse({
        title: "Road Damage Issue",
        description: "The road in our area is in very bad condition.",
        category: "Road Damage",
        complaint_needs_clarification: true,
        clarification_question: "சாலையில் என்ன பிரச்சனை உள்ளது?",
        answer_unclear: false,
        location_updates: {
          state: "unknown",
          district: "",
          city: "",
          locality: "",
          street: "",
          landmark: "",
        },
        landmark_skipped: false,
        assistant_reply: "சாலையில் என்ன பிரச்சனை உள்ளது?",
      }),
      pendingField: "complaint",
      askedLandmark: false,
      complaintFollowupCount: 0,
    });

    expect(turn1.updatedDraft.title).toBe("Road Damage Issue");
    expect(turn1.updatedDraft.category).toBe("Road Damage");
    // "unknown" placeholder must never be saved
    expect(turn1.updatedDraft.location.state).toBe("");
    expect(turn1.nextField).toBe("complaint");
    expect(turn1.complaintFollowupCount).toBe(1);
    expect(turn1.assistantReply).toBe("சாலையில் என்ன பிரச்சனை உள்ளது?");

    // Turn 2: Citizen explains potholes -> asks follow-up 2 (duration)
    const turn2 = mergeAssistantExtraction({
      language: "Tamil",
      userMessage: "சாலையில் நிறைய குழிகள் உள்ளன.",
      currentDraft: turn1.updatedDraft,
      extracted: assistantModelOutputSchema.parse({
        title: "Potholes on Area Road",
        description:
          "The road in our area is in very bad condition with many potholes.",
        category: "Road Damage",
        complaint_needs_clarification: true,
        clarification_question: "இந்த பிரச்சனை எவ்வளவு நாட்களாக உள்ளது?",
        answer_unclear: false,
        location_updates: {
          state: "",
          district: "",
          city: "",
          locality: "",
          street: "",
          landmark: "",
        },
        landmark_skipped: false,
        assistant_reply: "இந்த பிரச்சனை எவ்வளவு நாட்களாக உள்ளது?",
      }),
      pendingField: turn1.nextField,
      askedLandmark: turn1.askedLandmark,
      complaintFollowupCount: turn1.complaintFollowupCount,
    });

    expect(turn2.nextField).toBe("complaint");
    expect(turn2.complaintFollowupCount).toBe(2);

    // Turn 3: Citizen states duration -> transitions to asking State
    const turn3 = mergeAssistantExtraction({
      language: "Tamil",
      userMessage: "மூன்று மாதங்களாக உள்ளது.",
      currentDraft: turn2.updatedDraft,
      extracted: assistantModelOutputSchema.parse({
        title: "Severe Potholes on Road for Three Months",
        description:
          "The road in our area has had many potholes for the past three months. Kindly repair it.",
        category: "Road Damage",
        complaint_needs_clarification: false,
        clarification_question: "",
        answer_unclear: false,
        location_updates: {
          state: "",
          district: "",
          city: "",
          locality: "",
          street: "",
          landmark: "",
        },
        landmark_skipped: false,
        assistant_reply: "சரி. உங்கள் மாநிலம் எது?",
      }),
      pendingField: turn2.nextField,
      askedLandmark: turn2.askedLandmark,
      complaintFollowupCount: turn2.complaintFollowupCount,
    });

    expect(turn3.nextField).toBe("state");
    expect(turn3.readyForReview).toBe(false);

    // Turn 4: Citizen answers State ("தமிழ்நாடு.")
    const turn4 = mergeAssistantExtraction({
      language: "Tamil",
      userMessage: "தமிழ்நாடு.",
      currentDraft: turn3.updatedDraft,
      extracted: assistantModelOutputSchema.parse({
        title: "",
        description: "",
        category: "",
        complaint_needs_clarification: false,
        clarification_question: "",
        answer_unclear: false,
        location_updates: {
          state: "Tamil Nadu",
          district: "",
          city: "",
          locality: "",
          street: "",
          landmark: "",
        },
        landmark_skipped: false,
        assistant_reply: "உங்கள் மாவட்டம் எது?",
      }),
      pendingField: turn3.nextField,
      askedLandmark: turn3.askedLandmark,
      complaintFollowupCount: turn3.complaintFollowupCount,
    });

    expect(turn4.updatedDraft.location.state).toBe("Tamil Nadu");
    expect(turn4.nextField).toBe("district");

    // Turn 5: Unclear answer keeps nextField on district and asks to repeat
    const unclearTurn = mergeAssistantExtraction({
      language: "Tamil",
      userMessage: "...",
      currentDraft: turn4.updatedDraft,
      extracted: assistantModelOutputSchema.parse({
        title: "",
        description: "",
        category: "",
        complaint_needs_clarification: false,
        clarification_question: "",
        answer_unclear: true,
        location_updates: {
          state: "",
          district: "",
          city: "",
          locality: "",
          street: "",
          landmark: "",
        },
        landmark_skipped: false,
        assistant_reply:
          "மன்னிக்கவும், எனக்குத் தெளிவாகப் புரியவில்லை. உங்கள் மாவட்டம் எது?",
      }),
      pendingField: turn4.nextField,
      askedLandmark: turn4.askedLandmark,
      complaintFollowupCount: turn4.complaintFollowupCount,
    });
    expect(unclearTurn.nextField).toBe("district");

    // Turn 6: Citizen answers District ("கோயம்புத்தூர்."), then corrects to Tiruppur
    const turn6 = mergeAssistantExtraction({
      language: "Tamil",
      userMessage: "கோயம்புத்தூர்.",
      currentDraft: unclearTurn.updatedDraft,
      extracted: assistantModelOutputSchema.parse({
        title: "",
        description: "",
        category: "",
        complaint_needs_clarification: false,
        clarification_question: "",
        answer_unclear: false,
        location_updates: {
          state: "",
          district: "Coimbatore",
          city: "",
          locality: "",
          street: "",
          landmark: "",
        },
        landmark_skipped: false,
        assistant_reply: "உங்கள் நகரம் அல்லது ஊர் எது?",
      }),
      pendingField: unclearTurn.nextField,
      askedLandmark: unclearTurn.askedLandmark,
      complaintFollowupCount: unclearTurn.complaintFollowupCount,
    });
    expect(turn6.updatedDraft.location.district).toBe("Coimbatore");
    expect(turn6.nextField).toBe("city");

    const correctionTurn = mergeAssistantExtraction({
      language: "Tamil",
      userMessage: "மாவட்டம் திருப்பூர், கோயம்புத்தூர் இல்லை.",
      currentDraft: turn6.updatedDraft,
      extracted: assistantModelOutputSchema.parse({
        title: "",
        description: "",
        category: "",
        complaint_needs_clarification: false,
        clarification_question: "",
        answer_unclear: false,
        location_updates: {
          state: "",
          district: "Tiruppur",
          city: "",
          locality: "",
          street: "",
          landmark: "",
        },
        landmark_skipped: false,
        assistant_reply: "சரி, திருப்பூர் என மாற்றியுள்ளேன். உங்கள் நகரம் அல்லது ஊர் எது?",
      }),
      pendingField: turn6.nextField,
      askedLandmark: turn6.askedLandmark,
      complaintFollowupCount: turn6.complaintFollowupCount,
    });
    expect(correctionTurn.updatedDraft.location.district).toBe("Tiruppur");
    expect(correctionTurn.nextField).toBe("city");
  });

  it("marks readyForReview only when all required fields are filled and optional landmark is skipped", () => {
    const nearlyCompleteDraft = {
      title: "Severe Road Damage Issue",
      description:
        "The road in our area is in very bad condition and needs urgent repair.",
      category: "Road Damage" as const,
      original_text: "எங்கள் பகுதியில் சாலை மிகவும் மோசமாக உள்ளது.",
      location: {
        state: "Tamil Nadu",
        district: "Coimbatore",
        city: "Coimbatore",
        locality: "RS Puram",
        street: "DB Road",
        landmark: "",
      },
    };

    const finalTurn = mergeAssistantExtraction({
      language: "Tamil",
      userMessage: "இல்லை",
      currentDraft: nearlyCompleteDraft,
      extracted: assistantModelOutputSchema.parse({
        title: "",
        description: "",
        category: "",
        complaint_needs_clarification: false,
        clarification_question: "",
        location_updates: {
          state: "",
          district: "",
          city: "",
          locality: "",
          street: "",
          landmark: "",
        },
        landmark_skipped: true,
        assistant_reply: "நன்றி!",
      }),
      pendingField: "landmark",
      askedLandmark: false,
    });

    expect(finalTurn.readyForReview).toBe(true);
    expect(finalTurn.nextField).toBeNull();
    expect(finalTurn.askedLandmark).toBe(true);
  });

  it("validates assistant turn input and blocks unauthenticated POST /api/ai/assistant", async () => {
    expect(
      assistantTurnInputSchema.safeParse({
        language: "Tamil",
        userMessage: "",
        currentDraft: {
          title: "",
          description: "",
          category: "",
          original_text: "",
          location: {
            state: "",
            district: "",
            city: "",
            locality: "",
            street: "",
            landmark: "",
          },
        },
      }).success
    ).toBe(false);

    mockGetAuthContext.mockResolvedValue({
      configured: true,
      missingEnv: [],
      supabase: {},
      user: null,
      profile: null,
      isAdmin: false,
    });

    const { POST } = await import("@/app/api/ai/assistant/route");
    const res = await POST(
      new Request("http://localhost/api/ai/assistant", {
        method: "POST",
        body: JSON.stringify({
          language: "Tamil",
          userMessage: "எங்கள் பகுதியில் சாலை மிகவும் மோசமாக உள்ளது.",
          currentDraft: {
            title: "",
            description: "",
            category: "",
            original_text: "",
            location: {
              state: "",
              district: "",
              city: "",
              locality: "",
              street: "",
              landmark: "",
            },
          },
        }),
      })
    );
    expect(res.status).toBe(401);
  });

  it("extracts multiple location fields, duration, and preserves Gemini's conversational reply", () => {
    const emptyDraft = createEmptyAssistantDraft();

    const turn = mergeAssistantExtraction({
      language: "English",
      userMessage:
        "There is a water leakage problem for 4 days in Anna Nagar, Chennai, Tamil Nadu.",
      currentDraft: emptyDraft,
      extracted: assistantModelOutputSchema.parse({
        title: "Drinking Water Leakage in Anna Nagar",
        description:
          "There is a water leakage issue reported in Anna Nagar, Chennai, Tamil Nadu for the past four days.",
        category: "Water Supply",
        duration: "4 days",
        severity: "",
        additional_details: "",
        complaint_needs_clarification: false,
        clarification_question: "",
        answer_unclear: false,
        next_requested_field: "district",
        location_updates: {
          state: "Tamil Nadu",
          district: "",
          city: "Chennai",
          locality: "Anna Nagar",
          street: "",
          landmark: "",
        },
        landmark_skipped: false,
        confirmation_intent: "none",
        assistant_reply:
          "I understand, water leakage can waste a lot of water. Since you mentioned Anna Nagar in Chennai, Tamil Nadu, could you confirm which district and street this is on?",
      }),
      pendingField: "complaint",
      askedLandmark: false,
      complaintFollowupCount: 0,
    });

    expect(turn.updatedDraft.category).toBe("Water Supply");
    expect(turn.updatedDraft.duration).toBe("4 days");
    expect(turn.updatedDraft.location.locality).toBe("Anna Nagar");
    expect(turn.updatedDraft.location.city).toBe("Chennai");
    expect(turn.updatedDraft.location.state).toBe("Tamil Nadu");
    expect(turn.nextField).toBe("district");
    // Must preserve Gemini's warm conversational reply rather than overwriting with rigid fallback
    expect(turn.assistantReply).toContain("water leakage can waste a lot of water");
  });

  it("accepts null category in assistantModelOutputSchema and handles voice submit confirmation", () => {
    const parsedNullCat = assistantModelOutputSchema.parse({
      title: "",
      description: "",
      category: null,
      complaint_needs_clarification: false,
      clarification_question: "",
      answer_unclear: false,
      location_updates: {
        state: "",
        district: "",
        city: "",
        locality: "",
        street: "",
        landmark: "",
      },
      landmark_skipped: false,
      confirmation_intent: "submit",
      assistant_reply: "Submitting your complaint now.",
    });
    expect(parsedNullCat.category).toBe("");

    const readyDraft = {
      ...createEmptyAssistantDraft(),
      title: "Uncollected Garbage Near House",
      description: "Garbage has not been collected for four days near bus stop.",
      category: "Garbage Disposal" as const,
      original_text: "Garbage near house for 4 days",
      location: {
        state: "Tamil Nadu",
        district: "Chennai",
        city: "Chennai",
        locality: "Anna Nagar",
        street: "Second Avenue",
        landmark: "Near Bus Stop",
      },
    };

    const confirmTurn = mergeAssistantExtraction({
      language: "English",
      userMessage: "Yes, submit my complaint.",
      currentDraft: readyDraft,
      extracted: parsedNullCat,
      pendingField: null,
      askedLandmark: true,
      readyForReview: true,
    });

    expect(confirmTurn.readyForReview).toBe(true);
    expect(confirmTurn.confirmationAction).toBe("submit");
  });

  it("computes form sync progress, validates review fields, and chunks long TTS text", () => {
    const progress = getFormSyncProgress({
      title: "Broken Streetlight",
      description: "The streetlight has not been working for a week.",
      hasCategory: true,
      location: {
        state: "Tamil Nadu",
        district: "Chennai",
        city: "Chennai",
        locality: "Adyar",
        street: "",
        landmark: "",
      },
    });
    expect(progress.filledCount).toBe(7);
    expect(progress.totalCount).toBe(8);
    expect(progress.allRequiredReady).toBe(false);

    expect(
      validateComplaintDraftForReview({
        title: "Broken Streetlight",
        description: "The streetlight has not been working for a week.",
        location: {
          state: "Tamil Nadu",
          district: "Chennai",
          city: "Chennai",
          locality: "Adyar",
          street: "",
          landmark: "",
        },
      })
    ).toContain("Street");

    const longSummary =
      "Alright, I think I have all the details. " +
      "Your complaint is about uncollected garbage for four days on Second Avenue near the bus stop in Anna Nagar, Chennai, Tamil Nadu. " +
      "We also noted that no collection vehicle has arrived recently. " +
      "Does everything look correct, or would you like to change anything?";
    const chunks = splitTextForSpeech(longSummary);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.join(" ")).toContain("Anna Nagar");
  });

  it("wraps PCM16 audio in a valid RIFF/WAV header and protects POST /api/ai/tts with auth", async () => {
    const pcm = Buffer.alloc(4800);
    const wav = pcm16ToWavBuffer(pcm, 24000);
    expect(wav.toString("ascii", 0, 4)).toBe("RIFF");
    expect(wav.toString("ascii", 8, 12)).toBe("WAVE");
    expect(wav.readUInt32LE(24)).toBe(24000);
    expect(wav.length).toBe(44 + pcm.length);

    expect(
      ttsInputSchema.safeParse({
        text: "வணக்கம்! VoiceHelp-க்கு வரவேற்கிறேன்.",
        language: "Tamil",
      }).success
    ).toBe(true);

    mockGetAuthContext.mockResolvedValue({
      configured: true,
      missingEnv: [],
      supabase: {},
      user: null,
      profile: null,
      isAdmin: false,
    });

    const { POST } = await import("@/app/api/ai/tts/route");
    const res = await POST(
      new Request("http://localhost/api/ai/tts", {
        method: "POST",
        body: JSON.stringify({
          text: "வணக்கம்!",
          language: "Tamil",
        }),
      })
    );
    expect(res.status).toBe(401);
  });

  it("generates a VH-YYYY-XXXXXX tracking_code on POST /api/complaints and surfaces DB error details safely", async () => {
    let insertedPayload: Record<string, unknown> | null = null;

    const single = vi.fn().mockResolvedValue({
      data: {
        id: "c-new-1",
        tracking_code: "VH-2026-AB12CD",
        status: "Submitted",
      },
      error: null,
    });
    const selectAfterInsert = vi.fn(() => ({ single }));
    const insert = vi.fn((payload: Record<string, unknown>) => {
      insertedPayload = payload;
      return { select: selectAfterInsert };
    });

    const maybeSingle = vi.fn().mockResolvedValue({ data: null, error: null });
    const eq2 = vi.fn(() => ({ maybeSingle }));
    const eq1 = vi.fn(() => ({ eq: eq2 }));
    const select = vi.fn(() => ({ eq: eq1 }));
    const from = vi.fn(() => ({ select, insert }));

    mockGetAuthContext.mockResolvedValue({
      configured: true,
      missingEnv: [],
      supabase: { from },
      user: { id: "user-1", email: "citizen@example.com" },
      profile: { id: "user-1", role: "citizen" },
      isAdmin: false,
    });

    const { POST } = await import("@/app/api/complaints/route");
    const res = await POST(
      new Request("http://localhost/api/complaints", {
        method: "POST",
        body: JSON.stringify({
          title: "Streetlight Not Working",
          description: "Streetlight has been out for five days near the bus stop.",
          original_text: "Streetlight not working for five days",
          category: "Streetlight Problems",
          language: "English",
          location: {
            state: "Tamil Nadu",
            district: "Chennai",
            city: "Chennai",
            locality: "Anna Nagar",
            street: "Second Avenue",
            landmark: "Near Bus Stop",
          },
          idempotency_key: "22222222-2222-4222-8222-222222222222",
        }),
      })
    );

    const json = await res.json();
    expect(res.status).toBe(201);
    expect(insertedPayload).not.toBeNull();
    expect(String(insertedPayload!.tracking_code)).toMatch(/^VH-\d{4}-[A-F0-9]{6}$/);
    expect(json.complaint.id).toBe("c-new-1");
  });
});

const mockGenerateContent = vi.fn();
vi.mock("@google/genai", () => ({
  GoogleGenAI: class {
    models = {
      generateContent: (...args: unknown[]) => mockGenerateContent(...args),
    };
  },
  Type: {
    OBJECT: "OBJECT",
    STRING: "STRING",
    BOOLEAN: "BOOLEAN",
    ARRAY: "ARRAY",
  },
}));

describe("Multilingual TTS Architecture, 429 Cooldown & Voice Selection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetTtsServerStateForTests();
    resetSpeechClientStateForTests();
    process.env.GEMINI_API_KEY = "test-key-for-unit-tests";
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    resetSpeechClientStateForTests();
    resetTtsServerStateForTests();
  });

  it("selects best voices across Tamil, English, Hindi, Telugu and never falsely claims Tamil is available", () => {
    const fakeVoices = [
      { name: "Microsoft David - English (United States)", lang: "en-US" },
      { name: "Microsoft Heera - English (India)", lang: "en-IN" },
      { name: "Google हिन्दी", lang: "hi-IN" },
      { name: "Microsoft Valluvar - Tamil (Sri Lanka)", lang: "ta-LK" },
      { name: "Microsoft Shruti Online (Natural) - Telugu (India)", lang: "te-IN" },
    ] as unknown as SpeechSynthesisVoice[];

    expect(selectBestVoice(fakeVoices, "en-IN")?.lang).toBe("en-IN");
    expect(selectBestVoice(fakeVoices, "hi-IN")?.lang).toBe("hi-IN");
    // Falls back to compatible Tamil voice ta-LK when ta-IN is absent
    expect(selectBestVoice(fakeVoices, "ta-IN")?.lang).toBe("ta-LK");
    expect(selectBestVoice(fakeVoices, "te-IN")?.lang).toBe("te-IN");

    // Must NOT match English voices for Tamil
    const englishOnlyVoices = [
      { name: "Microsoft David", lang: "en-US" },
    ] as unknown as SpeechSynthesisVoice[];
    expect(selectBestVoice(englishOnlyVoices, "ta-IN")).toBeNull();
    expect(selectBestVoice(englishOnlyVoices, "hi-IN")).toBeNull();
    expect(selectBestVoice(englishOnlyVoices, "te-IN")).toBeNull();

    // checkVoiceAvailability returns voiceAvailable=false before voices are loaded
    vi.stubGlobal("window", {
      speechSynthesis: {
        getVoices: () => [],
        cancel: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      },
    });
    vi.stubGlobal("SpeechSynthesisUtterance", class {});
    expect(checkVoiceAvailability("ta-IN")).toEqual({
      voicesLoaded: false,
      voiceAvailable: false,
      matchedVoiceName: null,
    });
  });

  it("synthesizes audio via Gemini TTS and trips 429 cooldown without repeatedly calling exhausted quota", async () => {
    const pcmSample = Buffer.alloc(4800, 1).toString("base64");
    mockGenerateContent.mockResolvedValueOnce({
      candidates: [
        {
          content: {
            parts: [
              {
                inlineData: {
                  mimeType: "audio/L16;codec=pcm;rate=24000",
                  data: pcmSample,
                },
              },
            ],
          },
        },
      ],
    });

    const { synthesizeSpeechWithGemini } = await import("@/lib/ai/tts");
    const okRes = await synthesizeSpeechWithGemini({
      text: "வணக்கம்! VoiceHelp-க்கு வரவேற்கிறேன்.",
      language: "Tamil",
    });
    expect(okRes.provider).toBe("gemini");
    expect(okRes.contentType).toBe("audio/wav");
    expect(okRes.buffer.toString("ascii", 0, 4)).toBe("RIFF");

    // Second identical call comes from cache without hitting Gemini API again
    const cachedRes = await synthesizeSpeechWithGemini({
      text: "வணக்கம்! VoiceHelp-க்கு வரவேற்கிறேன்.",
      language: "Tamil",
    });
    expect(cachedRes.cached).toBe(true);
    expect(mockGenerateContent).toHaveBeenCalledTimes(1);

    // Simulate 429 RESOURCE_EXHAUSTED from Gemini TTS
    expect(parseRetryDelayMs('{"retryDelay":"2838s"}')).toBe(30 * 60 * 1000);
    mockGenerateContent.mockRejectedValueOnce(
      Object.assign(new Error('429 RESOURCE_EXHAUSTED "retryDelay":"120s"'), {
        status: 429,
      })
    );

    await expect(
      synthesizeSpeechWithGemini({ text: "New phrase", language: "Tamil" })
    ).rejects.toMatchObject({ statusCode: 429, code: "TTS_QUOTA_EXCEEDED" });

    expect(getGeminiTtsCooldownRemainingSeconds()).toBeGreaterThan(0);

    // Subsequent call during cooldown skips Gemini API completely
    await expect(
      synthesizeSpeechWithGemini({ text: "Another phrase", language: "Tamil" })
    ).rejects.toMatchObject({ statusCode: 429, code: "TTS_QUOTA_EXCEEDED" });
    expect(mockGenerateContent).toHaveBeenCalledTimes(2);
  });

  it("handles primary audio playback, 429 fallback to Browser Web Speech API, pause/resume/stop, repeat cache, and autoplay unblock", async () => {
    const audioInstances: Array<{
      src: string;
      muted: boolean;
      paused: boolean;
      play: ReturnType<typeof vi.fn>;
      pause: ReturnType<typeof vi.fn>;
      load: ReturnType<typeof vi.fn>;
      removeAttribute: ReturnType<typeof vi.fn>;
      onplay: (() => void) | null;
      onended: (() => void) | null;
      onerror: (() => void) | null;
    }> = [];

    class MockAudio {
      src = "";
      muted = false;
      paused = true;
      preload = "auto";
      onplay: (() => void) | null = null;
      onended: (() => void) | null = null;
      onerror: (() => void) | null = null;
      removeAttribute = vi.fn();
      load = vi.fn();
      pause = vi.fn(() => {
        this.paused = true;
      });
      play = vi.fn(async () => {
        this.paused = false;
        this.onplay?.();
      });
      constructor(src?: string) {
        if (src) this.src = src;
        audioInstances.push(this);
      }
    }

    const spokenUtterances: Array<{ text: string; lang: string; voice: unknown }> = [];
    const mockSynth = {
      speaking: false,
      paused: false,
      pending: false,
      getVoices: () => [
        { name: "Google தமிழ்", lang: "ta-IN" },
        { name: "Microsoft David", lang: "en-US" },
      ],
      speak: vi.fn((utt: { text: string; lang: string; voice: unknown; onstart?: () => void; onend?: () => void }) => {
        spokenUtterances.push({ text: utt.text, lang: utt.lang, voice: utt.voice });
        mockSynth.speaking = true;
        utt.onstart?.();
        setTimeout(() => {
          mockSynth.speaking = false;
          utt.onend?.();
        }, 5);
      }),
      cancel: vi.fn(),
      pause: vi.fn(),
      resume: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    };

    class MockUtterance {
      text: string;
      lang = "";
      voice: unknown = null;
      rate = 1;
      pitch = 1;
      onstart: (() => void) | null = null;
      onend: (() => void) | null = null;
      onerror: ((ev: { error?: string }) => void) | null = null;
      constructor(text: string) {
        this.text = text;
      }
    }

    const mockFetch = vi.fn();
    vi.stubGlobal("window", {
      speechSynthesis: mockSynth,
    });
    vi.stubGlobal("SpeechSynthesisUtterance", MockUtterance);
    vi.stubGlobal("Audio", MockAudio);
    vi.stubGlobal("fetch", mockFetch);
    vi.stubGlobal("URL", {
      createObjectURL: vi.fn(() => "blob:mock-audio"),
      revokeObjectURL: vi.fn(),
    });

    // 1. Primary Gemini TTS succeeds, caches for Repeat, and supports Pause/Resume/Stop
    const fakeWavBlob = new Blob([new Uint8Array(128)], { type: "audio/wav" });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      headers: new Headers({
        "Content-Type": "audio/wav",
        "X-VoiceHelp-TTS-Provider": "gemini",
      }),
      blob: async () => fakeWavBlob,
    });

    const onStart1 = vi.fn();
    const onEnd1 = vi.fn();
    speakText("வணக்கம்!", "ta-IN", { onStart: onStart1, onEnd: onEnd1 }, { language: "Tamil" });

    await vi.waitFor(() => expect(onStart1).toHaveBeenCalledWith("gemini"));
    expect(pauseSpeaking()).toBe(true);
    expect(resumeSpeaking()).toBe(true);
    audioInstances[audioInstances.length - 1].onended?.();
    expect(onEnd1).toHaveBeenCalled();

    // Repeat identical text uses client cache -> zero extra fetch calls
    const onStartRepeat = vi.fn();
    speakText("வணக்கம்!", "ta-IN", { onStart: onStartRepeat }, { language: "Tamil" });
    await vi.waitFor(() => expect(onStartRepeat).toHaveBeenCalledWith("gemini"));
    expect(mockFetch).toHaveBeenCalledTimes(1);
    stopSpeaking();

    // 2. Autoplay restriction triggers onAutoplayBlocked and resumeAutoplayBlockedPlayback replays it
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      headers: new Headers({ "Content-Type": "audio/wav" }),
      blob: async () => fakeWavBlob,
    });
    const sharedEl = audioInstances[0];
    const originalSharedPlay = sharedEl.play;
    sharedEl.play = vi.fn().mockRejectedValueOnce(
      Object.assign(new Error("Autoplay blocked"), { name: "NotAllowedError" })
    );
    const onAutoplayBlocked = vi.fn();
    const onResumeStart = vi.fn();
    speakText(
      "Audio test",
      "en-IN",
      { onAutoplayBlocked, onStart: onResumeStart },
      { language: "English" }
    );
    await vi.waitFor(() => expect(onAutoplayBlocked).toHaveBeenCalled());
    expect(hasPendingAutoplayPlayback()).toBe(true);

    sharedEl.play = originalSharedPlay;
    expect(resumeAutoplayBlockedPlayback()).toBe(true);
    await vi.waitFor(() => expect(onResumeStart).toHaveBeenCalledWith("gemini"));
    stopSpeaking();

    // 3. Gemini TTS 429 triggers client cooldown & immediately falls back to Browser Web Speech API
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 429,
      headers: new Headers({ "Retry-After": "180" }),
    });

    const onNotice = vi.fn();
    const onBrowserEnd = vi.fn();
    speakText(
      "எங்கள் தெருவில் குடிநீர் இல்லை.",
      "ta-IN",
      { onNotice, onEnd: onBrowserEnd },
      { language: "Tamil" }
    );

    await vi.waitFor(() => expect(onBrowserEnd).toHaveBeenCalled());
    expect(isNeuralTtsInCooldown()).toBe(true);
    expect(onNotice).toHaveBeenCalledWith(
      "AI voice is temporarily unavailable. Trying another voice provider."
    );
    expect(spokenUtterances.some((u) => u.lang === "ta-IN")).toBe(true);

    // Subsequent call during cooldown skips /api/ai/tts completely and uses browser fallback directly
    const fetchCallsBeforeCooldownTurn = mockFetch.mock.calls.length;
    const onCooldownEnd = vi.fn();
    speakText(
      "மீண்டும் நன்றி",
      "ta-IN",
      { onEnd: onCooldownEnd },
      { language: "Tamil" }
    );
    await vi.waitFor(() => expect(onCooldownEnd).toHaveBeenCalled());
    expect(mockFetch.mock.calls.length).toBe(fetchCallsBeforeCooldownTurn);
  });
});
