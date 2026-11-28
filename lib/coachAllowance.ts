// A functions HTTP 429 may expose a Response via FunctionsHttpError.context.
// Never display arbitrary server error text or private provider details.
export async function coachAllowanceMessage(error:unknown):Promise<string|null>{
  const context=(error as {context?: {status?:number;json?:()=>Promise<unknown>}}|null)?.context;
  if(!context||![429,422,503].includes(context.status??0)||typeof context.json!=='function')return null;
  try{
    const data=await context.json() as {code?:string;appLimited?:boolean};
    const safety:Record<string,string>={INTENT_CLARIFICATION:'Please clarify the safe outcome you want before Coach creates a plan.',INTENT_BLOCKED:'Coach cannot help plan harm, exploitation or malicious destruction. You can ask for help with a safe alternative.',INTENT_SUPPORT:'Your safety matters. If you or someone else may be in danger, move toward safety and contact someone you trust or local emergency services. For a US mental health crisis, call or text 988.',INTENT_UNAVAILABLE:'The safety check is temporarily unavailable. Nothing new was prepared. Please try again.'};
    if(data?.code&&Object.prototype.hasOwnProperty.call(safety,data.code))return safety[data.code];
    if(data?.code!=='COACH_ALLOWANCE_REACHED')return null;
    return data.appLimited?'Coach has reached its shared beta allowance. Saved plans and tools still work.':'Today’s Coach allowance is used. Saved plans and tools still work. Allowances reset at midnight UTC.';
  }catch{return null;}
}
