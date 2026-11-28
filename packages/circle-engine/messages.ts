export type CircleRequest = { id:string; sender_id:string; recipient_id:string; kind:'advice'|'encouragement'|'help'; body:string; created_at:string };
export type CircleReply = { id:string; request_id:string; sender_id:string; body:string; created_at:string };
