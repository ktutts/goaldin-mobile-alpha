/** Pure shared Circle view rules. The authenticated server remains the authorization boundary. */
export type ConnectionRow = { member_id: string; display_name: string; status: string };
export type CirclePerson = { id: string; name: string; kind: 'Inner 5' | 'Network' };
export function acceptedConnections<I extends ConnectionRow, N extends ConnectionRow>(inner: readonly I[], network: readonly N[]) {
  const acceptedInner = inner.filter(n => n.status === 'accepted');
  const acceptedNetwork = network.filter(n => n.status === 'accepted');
  const acceptedPeople: CirclePerson[] = [
    ...acceptedInner.map(n => ({ id: n.member_id, name: n.display_name || 'Friend', kind: 'Inner 5' as const })),
    ...acceptedNetwork.filter(n => !acceptedInner.some(i => i.member_id === n.member_id))
      .map(n => ({ id: n.member_id, name: n.display_name || 'Connection', kind: 'Network' as const }))
  ];
  return { acceptedInner, acceptedNetwork, acceptedPeople };
}
export type MessageParticipants = { sender_id: string; recipient_id: string };
export function visibleThreads<T extends MessageParticipants>(circleRequests: readonly T[], selfId: string, acceptedPeople: readonly {id: string}[]): T[] {
  return circleRequests.filter(r => !!selfId && ((r.sender_id===selfId && acceptedPeople.some(p=>p.id===r.recipient_id)) || (r.recipient_id===selfId && acceptedPeople.some(p=>p.id===r.sender_id))));
}
