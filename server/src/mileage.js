export function distanceDeltaKm(totalDistanceMeters, previousTotalMeters, segmentDistanceMeters) {
  const current = Number(totalDistanceMeters);
  const previous = Number(previousTotalMeters);
  const segment = Number(segmentDistanceMeters);
  const segmentKm = Number.isFinite(segment) && segment > 0 ? segment / 1000 : 0;

  if (Number.isFinite(current) && totalDistanceMeters !== null && totalDistanceMeters !== undefined) {
    if (!Number.isFinite(previous) || previousTotalMeters === null || previousTotalMeters === undefined) return segmentKm;
    if (current >= previous) return (current - previous) / 1000;
    return segmentKm;
  }
  return segmentKm;
}
