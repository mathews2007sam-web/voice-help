export const COMPLAINT_CATEGORIES = [
  "Water Supply",
  "Road Damage",
  "Garbage Disposal",
  "Streetlight Problems",
  "Drainage Problems",
  "Electricity Problems",
  "Public Sanitation",
  "Other Civic Issues",
] as const;

export type ComplaintCategory = (typeof COMPLAINT_CATEGORIES)[number];

export const COMPLAINT_STATUSES = [
  "Submitted",
  "Under Review",
  "In Progress",
  "Resolved",
  "Rejected",
] as const;

export type ComplaintStatus = (typeof COMPLAINT_STATUSES)[number];

export const ACTIVE_PROGRESS_STEPS: ComplaintStatus[] = [
  "Submitted",
  "Under Review",
  "In Progress",
  "Resolved",
];

export type SupportedLanguage = "Tamil" | "English" | "Hindi" | "Telugu";

export interface LanguageOption {
  value: SupportedLanguage;
  locale: string;
  label: string;
  nativeLabel: string;
  sampleComplaint: string;
  placeholder: string;
}

export const SUPPORTED_LANGUAGES: LanguageOption[] = [
  {
    value: "Tamil",
    locale: "ta-IN",
    label: "Tamil",
    nativeLabel: "தமிழ்",
    sampleComplaint: "எங்கள் தெருவில் நான்கு நாட்களாக குடிநீர் வரவில்லை.",
    placeholder:
      "உங்கள் புகாரை தமிழில் பேசவும் அல்லது தட்டச்சு செய்யவும் (எ.கா., தெருவில் குடிநீர் வரவில்லை)...",
  },
  {
    value: "English",
    locale: "en-IN",
    label: "English",
    nativeLabel: "English",
    sampleComplaint:
      "The streetlights on 2nd Cross Street have not been working for the past five days, making the street dark and unsafe at night.",
    placeholder:
      "Speak or type your civic complaint in English (e.g., broken streetlight or water supply issue)...",
  },
  {
    value: "Hindi",
    locale: "hi-IN",
    label: "Hindi",
    nativeLabel: "हिन्दी",
    sampleComplaint:
      "हमारे क्षेत्र में पिछले पांच दिनों से कचरा नहीं उठाया गया है और सड़क पर गंदगी फैली हुई है।",
    placeholder:
      "अपनी नागरिक शिकायत हिंदी में बोलें या लिखें (जैसे कचरा, पानी या सड़क की समस्या)...",
  },
  {
    value: "Telugu",
    locale: "te-IN",
    label: "Telugu",
    nativeLabel: "తెలుగు",
    sampleComplaint:
      "మా వీధిలో నాలుగు రోజులుగా డ్రైనేజీ నీరు రోడ్డుపైకి వస్తోంది. దయచేసి వెంటనే మరమ్మతులు చేయించండి.",
    placeholder:
      "మీ పౌర ఫిర్యాదును తెలుగులో మాట్లాడండి లేదా టైప్ చేయండి...",
  },
];

export const STATUS_STYLES: Record<
  ComplaintStatus,
  {
    badge: string;
    dot: string;
    description: string;
  }
> = {
  Submitted: {
    badge: "bg-blue-50 text-blue-700 border-blue-200",
    dot: "bg-blue-600",
    description: "Complaint has been logged in VoiceHelp and awaits initial review.",
  },
  "Under Review": {
    badge: "bg-amber-50 text-amber-800 border-amber-200",
    dot: "bg-amber-500",
    description: "An administrator is reviewing the complaint details and location.",
  },
  "In Progress": {
    badge: "bg-indigo-50 text-indigo-700 border-indigo-200",
    dot: "bg-indigo-600",
    description: "Resolution action is currently in progress (demonstration workflow).",
  },
  Resolved: {
    badge: "bg-emerald-50 text-emerald-700 border-emerald-200",
    dot: "bg-emerald-600",
    description: "This complaint has been marked as resolved.",
  },
  Rejected: {
    badge: "bg-rose-50 text-rose-700 border-rose-200",
    dot: "bg-rose-600",
    description: "This complaint was closed or rejected; see administrator comments.",
  },
};

export const CATEGORY_DESCRIPTIONS: Record<ComplaintCategory, string> = {
  "Water Supply": "Drinking water shortage, contaminated water, or leaking pipelines",
  "Road Damage": "Potholes, broken pavements, dug-up or unsafe roads",
  "Garbage Disposal": "Uncollected waste, overflowing bins, or illegal dumping",
  "Streetlight Problems": "Non-functional, flickering, or damaged street lighting",
  "Drainage Problems": "Blocked drains, sewage overflow, or stagnant rainwater",
  "Electricity Problems": "Exposed wires, frequent outages, or damaged poles",
  "Public Sanitation": "Public toilet maintenance, unhygienic public spaces",
  "Other Civic Issues": "Parks, public signage, stray hazards, or other local issues",
};

export type AssistantFieldKey =
  | "complaint"
  | "state"
  | "district"
  | "city"
  | "locality"
  | "street"
  | "landmark";

export const LOCALIZED_ASSISTANT_PROMPTS: Record<
  SupportedLanguage,
  {
    greeting: string;
    complaint: string;
    clarifyRepeat: string;
    state: string;
    district: string;
    city: string;
    locality: string;
    street: string;
    landmark: string;
    readyForReview: string;
    submissionSuccess: string;
    editPrompt: string;
    addDetailsPrompt: string;
    missingVoiceNotice: string;
  }
> = {
  Tamil: {
    greeting:
      "வணக்கம்! VoiceHelp-க்கு வரவேற்கிறேன். உங்கள் பகுதியில் இருக்கும் பிரச்சனையைப் புகார் செய்ய நான் உதவுகிறேன். என்ன பிரச்சனை நடக்குது? உங்கள் சொந்த வார்த்தைகளில் தாராளமாகச் சொல்லுங்கள்.",
    complaint:
      "புரிகிறது. உங்கள் பகுதியில் உள்ள பிரச்சனையை இன்னும் கொஞ்சம் தெளிவாகச் சொல்ல முடியுமா?",
    clarifyRepeat:
      "மன்னிக்கவும், எனக்குச் சரியாகக் கேட்கவில்லை. தயவுசெய்து மீண்டும் ஒருமுறை சொல்ல முடியுமா?",
    state: "சரி, இது எந்த மாநிலத்தில் நடக்கிறது?",
    district: "இது எந்த மாவட்டத்தில் உள்ளது?",
    city: "எந்த நகரம் அல்லது ஊர் என்று சொல்ல முடியுமா?",
    locality: "இது எந்தப் பகுதி அல்லது ஏரியாவில் நடக்கிறது?",
    street: "தெருவின் பெயர் என்ன என்று தெரியுமா?",
    landmark:
      "அருகில் ஏதாவது அடையாளம் (Landmark) உள்ளதா? அது இடத்தைக் கண்டுபிடிக்க உதவும். இல்லையென்றால் 'இல்லை' எனச் சொல்லலாம்.",
    readyForReview:
      "சரி, தேவையான எல்லா விவரங்களும் கிடைத்துவிட்டன. எல்லாமே சரியாக இருக்கிறதா என்று ஒருமுறை சுருக்கமாகச் சொல்கிறேன். சரிபார்த்து உறுதிப்படுத்துங்கள், ஏதாவது மாற்ற வேண்டுமென்றால் சொல்லுங்கள்.",
    submissionSuccess:
      "உங்கள் புகார் வெற்றிகரமாகப் பதிவு செய்யப்பட்டது. VoiceHelp-ஐப் பயன்படுத்தியதற்கு நன்றி.",
    editPrompt:
      "சரி, எந்த விவரத்தை மாற்ற வேண்டும் என்று சொல்லுங்கள், அல்லது வலது பக்கத்தில் உள்ள படிவத்திலும் நேரடியாகத் திருத்தலாம்.",
    addDetailsPrompt:
      "நிச்சயமாக, இன்னும் என்ன விவரங்களைச் சேர்க்க விரும்புகிறீர்கள்? தாராளமாகச் சொல்லுங்கள்.",
    missingVoiceNotice:
      "உங்கள் உலாவியில் தமிழ் (ta-IN) குரல் வசதி நிறுவப்படவில்லை. AI பதில்கள் கீழே உரையாகத் தொடர்ந்து காட்டப்படும்.",
  },
  English: {
    greeting:
      "Hello! Welcome to VoiceHelp. I'm here to help you report civic problems. What is happening? Feel free to explain it in your own words.",
    complaint:
      "I see. Could you share a little more detail about what is happening?",
    clarifyRepeat:
      "No problem, I didn't catch that clearly. Could you please say that again?",
    state: "Which state is this happening in?",
    district: "Okay, and which district is that in?",
    city: "Which city or town is this?",
    locality: "Could you tell me which area or locality this is happening in?",
    street: "Do you know the street name?",
    landmark:
      "Could you tell me a nearby landmark? That will help identify the location easily, or you can say 'none' to skip.",
    readyForReview:
      "Alright, I think I have all the details. Does everything look correct, or would you like to change anything?",
    submissionSuccess:
      "Your complaint has been registered successfully. Thank you for using VoiceHelp.",
    editPrompt:
      "Sure, just tell me what you'd like to change, or you can edit any field directly in the preview panel.",
    addDetailsPrompt:
      "Of course! What extra details would you like me to add to your complaint?",
    missingVoiceNotice:
      "An English (en-IN) text-to-speech voice was not detected in this browser. AI responses remain visible as text below.",
  },
  Hindi: {
    greeting:
      "नमस्ते! VoiceHelp में आपका स्वागत है। मैं आपकी नागरिक समस्या दर्ज करने में मदद करने के लिए यहाँ हूँ। बताइए, क्या परेशानी हो रही है? आप आराम से अपने शब्दों में बता सकते हैं।",
    complaint:
      "मैं समझ रहा हूँ। क्या आप इस समस्या के बारे में थोड़ा और विस्तार से बता सकते हैं?",
    clarifyRepeat:
      "माफ कीजिए, मैं ठीक से सुन नहीं पाया। कोई बात नहीं, कृपया एक बार फिर बता दीजिए।",
    state: "ठीक है, यह समस्या किस राज्य में हो रही है?",
    district: "और यह किस जिले में पड़ता है?",
    city: "यह किस शहर या कस्बे में है?",
    locality: "क्या आप बता सकते हैं यह किस इलाके या मोहल्ले में हो रहा है?",
    street: "गली या सड़क का नाम क्या है?",
    landmark:
      "क्या पास में कोई जाना-पहचाना स्थान (Landmark) है? इससे जगह पहचानने में आसानी होगी। न होने पर 'नहीं' कह सकते हैं।",
    readyForReview:
      "ठीक है, मेरे पास लगभग सारी जानकारी आ गई है। क्या सब कुछ सही लग रहा है, या आप कुछ बदलना चाहेंगे?",
    submissionSuccess:
      "आपकी शिकायत सफलतापूर्वक दर्ज हो गई है। VoiceHelp का उपयोग करने के लिए धन्यवाद।",
    editPrompt:
      "जी बिल्कुल, बताइए क्या बदलना है? आप चाहें तो दाईं ओर दिए फॉर्म में भी सीधे सुधार कर सकते हैं।",
    addDetailsPrompt:
      "ज़रूर! आप अपनी शिकायत में और क्या जानकारी जोड़ना चाहते हैं?",
    missingVoiceNotice:
      "आपके ब्राउज़र में हिंदी (hi-IN) आवाज़ उपलब्ध नहीं है। AI के सभी जवाब नीचे टेक्स्ट के रूप में दिखते रहेंगे।",
  },
  Telugu: {
    greeting:
      "నమస్కారం! VoiceHelp కు స్వాగతం. మీ ప్రాంతంలోని సమస్యను నమోదు చేయడానికి నేను సహాయం చేస్తాను. ఏమైందో మీ సొంత మాటల్లో చెప్పండి, నేను వింటున్నాను.",
    complaint:
      "అర్థమైంది. ఈ సమస్య గురించి ఇంకొంచెం వివరంగా చెప్పగలరా?",
    clarifyRepeat:
      "క్షమించండి, నాకు స్పష్టంగా వినిపించలేదు. పర్వాలేదు, దయచేసి మళ్లీ ఒకసారి చెప్పగలరా?",
    state: "సరే, ఇది ఏ రాష్ట్రంలో జరుగుతోంది?",
    district: "మరి ఇది ఏ జిల్లాలో ఉంది?",
    city: "ఇది ఏ నగరం లేదా పట్టణం?",
    locality: "ఇది ఏ ప్రాంతం లేదా కాలనీలో ఉందో చెప్పగలరా?",
    street: "వీధి లేదా రోడ్డు పేరు ఏమిటో తెలుసా?",
    landmark:
      "దగ్గరలో ఏదైనా గుర్తు (Landmark) ఉందా? అది లొకేషన్ గుర్తించడానికి సహాయపడుతుంది. లేకపోతే 'లేదు' అని చెప్పవచ్చు.",
    readyForReview:
      "సరే, అన్ని వివరాలు నాకు అందాయి. అన్నీ సరిగ్గా ఉన్నాయా, లేక ఏదైనా మార్చాలనుకుంటున్నారా?",
    submissionSuccess:
      "మీ ఫిర్యాదు విజయవంతంగా నమోదు చేయబడింది. VoiceHelp ను ఉపయోగించినందుకు ధన్యవాదాలు.",
    editPrompt:
      "తప్పకుండా, ఏ వివరం మార్చాలో చెప్పండి లేదా పక్కన ఉన్న ఫారమ్‌లో నేరుగా మార్చుకోవచ్చు.",
    addDetailsPrompt:
      "ఖచ్చితంగా! మీ ఫిర్యాదులో ఇంకా ఏ వివరాలు చేర్చాలనుకుంటున్నారో చెప్పండి.",
    missingVoiceNotice:
      "మీ బ్రౌజర్‌లో తెలుగు (te-IN) వాయిస్ అందుబాటులో లేదు. AI సమాధానాలు క్రింద టెక్స్ట్ రూపంలో కనిపిస్తాయి.",
  },
};
