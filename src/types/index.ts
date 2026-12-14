export * from "./booking";
export * from "./websiteLead";
export * from "./document";
export * from "./signature";
export * from "./toolLead";
export * from "./pdfjs";
export * from "./invoice";
export * from "./customer";
export * from "./settings";


export interface Plan {

  id: string;
  name: string;
  price_aud: number;
  duration_minutes: number;
  slug?: string;
  description?: string;
}


export interface AuditLog {
  id: string;
  user_id?: string;
  action: string;
  entity_type: string;
  entity_id: string;
  details?: Record<string, unknown>;
  created_at: string;
}

export interface StripeEvent {
  id: string;
  created_at: string;
}
