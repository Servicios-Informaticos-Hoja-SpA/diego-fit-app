export interface ParsedGpxSummary {
  distanceKm?: string;
  durationMin?: string;
  elevationGainM?: string;
  date?: string;
  title?: string;
}

export async function parseGpxFile(file: File): Promise<ParsedGpxSummary | null> {
  try {
    const text = await file.text();
    const doc = new DOMParser().parseFromString(text, "application/xml");
    const pts = Array.from(doc.querySelectorAll("trkpt"));
    if (pts.length < 2) return null;

    const toRad = (d: number) => (d * Math.PI) / 180;
    let distM = 0;
    let elevGain = 0;
    let prevLat = Number(pts[0].getAttribute("lat"));
    let prevLon = Number(pts[0].getAttribute("lon"));
    let prevEle = Number(pts[0].querySelector("ele")?.textContent ?? NaN);
    const firstTime = pts[0].querySelector("time")?.textContent;
    const lastTime = pts[pts.length - 1].querySelector("time")?.textContent;

    for (let i = 1; i < pts.length; i++) {
      const lat = Number(pts[i].getAttribute("lat"));
      const lon = Number(pts[i].getAttribute("lon"));
      const dLat = toRad(lat - prevLat);
      const dLon = toRad(lon - prevLon);
      const a =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(toRad(prevLat)) *
          Math.cos(toRad(lat)) *
          Math.sin(dLon / 2) ** 2;
      distM += 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
      prevLat = lat;
      prevLon = lon;

      const ele = Number(pts[i].querySelector("ele")?.textContent ?? NaN);
      if (Number.isFinite(ele) && Number.isFinite(prevEle) && ele > prevEle) {
        elevGain += ele - prevEle;
      }
      if (Number.isFinite(ele)) prevEle = ele;
    }

    const result: ParsedGpxSummary = {};
    if (distM > 50) result.distanceKm = (distM / 1000).toFixed(2);
    if (elevGain > 0) result.elevationGainM = String(Math.round(elevGain));
    if (firstTime && lastTime) {
      const sec =
        (new Date(lastTime).getTime() - new Date(firstTime).getTime()) / 1000;
      if (sec > 30) result.durationMin = (sec / 60).toFixed(1);
      result.date = firstTime.slice(0, 10);
    }
    const nameNode = doc.querySelector("trk > name")?.textContent?.trim();
    if (nameNode) result.title = nameNode;
    return result;
  } catch {
    return null;
  }
}
