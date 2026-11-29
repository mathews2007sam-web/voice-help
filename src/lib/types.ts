import type {
  ComplaintCategory,
  ComplaintStatus,
  SupportedLanguage,
} from "./constants";

export type UserRole = "citizen" | "admin";

export interface Profile {
  id: string;
  full_name: string;
  email: string;
  role: UserRole;
  created_at: string;
}

export interface LocationDetails {
  state: string;
  district: string;
  city: string;
  locality: string;
  street: string;
  landmark?: string;
}

export interface Complaint {
  id: string;
  tracking_code: string;
  user_id: string;
  title: string;
  description: string;
  original_text: string;
  category: ComplaintCategory;
  language: SupportedLanguage;
  state: string;
  district: string;
  city: string;
  locality: string;
  street: string;
  landmark: string | null;
  status: ComplaintStatus;
  idempotency_key: string | null;
  created_at: string;
  updated_at: string;
}

export interface ComplaintHistory {
  id: string;
  complaint_id: string;
  previous_status: ComplaintStatus | null;
  new_status: ComplaintStatus;
  admin_comment: string | null;
  updated_by: string | null;
  updated_at: string;
}

export interface ComplaintWithHistory extends Complaint {
  history: ComplaintHistory[];
  citizen?: {
    full_name: string;
    email: string;
  } | null;
}

export interface AIComplaintResponse {
  title: string;
  description: string;
  category: ComplaintCategory;
  language: SupportedLanguage;
  missing_information: string[];
}

export type AssistantPendingField =
  | "complaint"
  | "state"
  | "district"
  | "city"
  | "locality"
  | "street"
  | "landmark";

export type AssistantConfirmationAction =
  | "none"
  | "submit"
  | "edit"
  | "add_details";

export interface AssistantDraft {
  title: string;
  description: string;
  category: ComplaintCategory | "";
  original_text: string;
  duration?: string;
  severity?: string;
  additional_details?: string;
  location: {
    state: string;
    district: string;
    city: string;
    locality: string;
    street: string;
    landmark: string;
  };
}

export interface AssistantChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  fieldHint?: AssistantPendingField | "ready" | "submitted" | null;
}

export interface AssistantTurnResponse {
  assistantReply: string;
  updatedDraft: AssistantDraft;
  updatedFields: string[];
  nextField: AssistantPendingField | null;
  askedLandmark: boolean;
  complaintFollowupCount: number;
  readyForReview: boolean;
  confirmationAction?: AssistantConfirmationAction;
  modelUsed?: string;
}
