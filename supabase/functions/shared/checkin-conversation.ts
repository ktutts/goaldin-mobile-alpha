// V54: Separate the person's words from generated check-in context.
// Compatible with earlier clients that send a composed note and reportedNote.
const clean = (v: unknown, n: number) => typeof v === 'string' ? v.trim().slice(0, n) : '';
const generatedLine = /^(?:Today's optional daily report:|Respond to my actual update\.|Respond to my written update first\.|It is midday(?:\.| \()|Please suggest one practical (?:thing|way)|OPTIONAL CONNECTED HEALTH READINGS, provided for this single Coach reply)/;
export function writtenCheckinUpdate(request: Record<string, unknown>): string {
  if (typeof request.reportedNote === 'string') return clean(request.reportedNote, 2500);
  // Older clients may send only an ordinary note, or a composed questionnaire.
  const lines = clean(request.note, 2500).split('\n');
  const firstGenerated = lines.findIndex(line => generatedLine.test(line.trim()));
  return (firstGenerated < 0 ? lines : lines.slice(0, firstGenerated)).join('\n').trim();
}
export function checkinConversation(request: Record<string, unknown>) {
  const writtenUpdate = writtenCheckinUpdate(request);
  const followUp = clean(request.followUp, 700);
  // Extract only generated background after the written update for legacy clients.
  const note = clean(request.note, 4500);
  const suffix = writtenUpdate && note.startsWith(writtenUpdate) ? note.slice(writtenUpdate.length) : writtenUpdate ? '' : note;
  const legacyReport = suffix.split('\n').find(line => line.startsWith("Today's optional daily report:")) || '';
  const wearableStart = suffix.indexOf('OPTIONAL CONNECTED HEALTH READINGS, provided for this single Coach reply');
  const legacyWearable = wearableStart < 0 ? '' : suffix.slice(wearableStart).split('\n').filter(line => !line.startsWith('Treat readings as estimates')).join('\n');
  const report = (typeof request.dailyReportContext === 'string' ? clean(request.dailyReportContext, 600) : clean(legacyReport, 600)).replace(/sore or worn down/g, 'worn down');
  const wearable = followUp ? '' : typeof request.wearableContext === 'string' ? clean(request.wearableContext, 1800) : clean(legacyWearable, 1800);
  return {
    latestUserMessage: followUp || writtenUpdate,
    earlierWrittenUpdate: followUp ? writtenUpdate : '',
    supportingContext: { dailyReport: report, selectedWearableReadings: wearable },
    hasWrittenMessage: !!(followUp || writtenUpdate),
  };
}
