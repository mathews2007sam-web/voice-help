import type { SupportedLanguage } from "@/lib/constants";
import type { AssistantDraft } from "@/lib/types";

export const CONFIRMATION_UI_COPY: Record<
  SupportedLanguage,
  {
    summaryHeader: string;
    confirmQuestion: string;
    submitBtn: string;
    editBtn: string;
    addDetailsBtn: string;
  }
> = {
  English: {
    summaryHeader: "Ready to Confirm & Submit",
    confirmQuestion:
      "Does everything look correct, or would you like to change anything?",
    submitBtn: "Yes, submit my complaint",
    editBtn: "I want to edit something",
    addDetailsBtn: "I want to add more details",
  },
  Tamil: {
    summaryHeader: "புகாரைச் சரிபார்த்து உறுதிப்படுத்தவும்",
    confirmQuestion:
      "எல்லா விவரங்களும் சரியாக உள்ளதா, அல்லது ஏதாவது மாற்ற வேண்டுமா?",
    submitBtn: "ஆம், என் புகாரைப் பதிவு செய்யுங்கள்",
    editBtn: "ஏதாவது திருத்த வேண்டும்",
    addDetailsBtn: "மேலும் விவரங்கள் சேர்க்க வேண்டும்",
  },
  Hindi: {
    summaryHeader: "शिकायत की पुष्टि करें",
    confirmQuestion:
      "क्या सारी जानकारी सही है, या आप कुछ बदलना चाहते हैं?",
    submitBtn: "हाँ, मेरी शिकायत दर्ज करें",
    editBtn: "मुझे कुछ बदलना है",
    addDetailsBtn: "मुझे और जानकारी जोड़नी है",
  },
  Telugu: {
    summaryHeader: "ఫిర్యాదును నిర్ధారించండి",
    confirmQuestion:
      "అన్ని వివరాలు సరిగ్గా ఉన్నాయా, లేక ఏదైనా మార్చాలనుకుంటున్నారా?",
    submitBtn: "అవును, నా ఫిర్యాదును నమోదు చేయండి",
    editBtn: "నేను ఏదైనా మార్చాలనుకుంటున్నాను",
    addDetailsBtn: "నేను మరిన్ని వివరాలు చేర్చాలనుకుంటున్నాను",
  },
};

export function buildReadableComplaintSummary(
  draft: AssistantDraft
): string {
  const parts = [
    draft.title ? `Issue: ${draft.title}` : "",
    draft.category ? `Category: ${draft.category}` : "",
    draft.duration ? `Duration: ${draft.duration}` : "",
    draft.location.street || draft.location.locality
      ? `Address: ${[
          draft.location.street,
          draft.location.locality,
          draft.location.city,
          draft.location.district,
          draft.location.state,
        ]
          .filter(Boolean)
          .join(", ")}`
      : "",
    draft.location.landmark ? `Landmark: ${draft.location.landmark}` : "",
  ].filter(Boolean);

  return parts.join(" • ");
}
