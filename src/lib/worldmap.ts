// v0.5.3: real offline world map. Simplified continent outlines authored
// for this repo (coarse lon/lat polygons, no external tiles, no tile-server
// IP leak, works under file://). Equirectangular projection into a
// 100x50 viewBox; land, pins and arcs all use projectMap so they line up.
export function projectMap(lat: number, lon: number): { x: number; y: number } {
  const clat = Math.max(-90, Math.min(90, lat)), clon = Math.max(-180, Math.min(180, lon));
  return { x: ((clon + 180) / 360) * 100, y: ((90 - clat) / 180) * 50 };
}

type Poly = { id: string; label: string; labelEs: string; labelAt: [number, number]; points: [number, number][] };
// [lon, lat] pairs, coarse coastlines — recognizable continents, not survey data.
export const CONTINENTS: Poly[] = [
  { id: "north-america", label: "North America", labelEs: "América del Norte", labelAt: [-102, 48], points: [
    [-168,66],[-162,60],[-158,56],[-150,60],[-140,60],[-133,57],[-128,52],[-124,46],[-122,37],[-117,33],
    [-114,29],[-110,24],[-105,20],[-102,18],[-97,16],[-92,15],[-87,13],[-83,9],[-79,9],[-83,15],[-88,16],
    [-87,21],[-90,21],[-94,18],[-97,22],[-97,26],[-94,29],[-89,30],[-84,30],[-81,26],[-80,32],[-76,35],
    [-74,40],[-70,44],[-65,50],[-60,52],[-65,60],[-72,62],[-78,62],[-82,66],[-88,66],[-95,69],[-105,68],
    [-115,68],[-125,70],[-135,69],[-145,70],[-152,70],[-158,71],[-165,68]] },
  { id: "greenland", label: "Greenland", labelEs: "Groenlandia", labelAt: [-42, 72], points: [
    [-58,64],[-52,60],[-44,60],[-40,63],[-32,68],[-22,70],[-20,76],[-28,82],[-45,80],[-55,76],[-58,70]] },
  { id: "south-america", label: "South America", labelEs: "América del Sur", labelAt: [-60, -18], points: [
    [-79,9],[-72,12],[-64,10],[-55,6],[-50,0],[-44,-3],[-35,-8],[-39,-15],[-40,-22],[-48,-26],[-52,-33],
    [-58,-39],[-62,-41],[-65,-45],[-67,-50],[-69,-54],[-71,-54],[-74,-50],[-74,-44],[-72,-37],[-70,-30],
    [-70,-20],[-75,-15],[-79,-8],[-81,-4],[-80,1],[-77,4]] },
  { id: "africa", label: "Africa", labelEs: "África", labelAt: [20, 6], points: [
    [-6,35],[10,37],[11,34],[20,32],[30,31],[32,31],[35,28],[38,22],[40,15],[43,12],[48,11],[51,12],
    [48,5],[42,-2],[40,-10],[38,-18],[35,-24],[32,-29],[28,-33],[20,-35],[17,-32],[15,-27],[12,-18],
    [13,-12],[9,-1],[9,4],[4,6],[-2,5],[-8,5],[-13,8],[-17,15],[-17,21],[-15,27],[-10,31]] },
  { id: "madagascar", label: "Madagascar", labelEs: "Madagascar", labelAt: [47, -19], points: [
    [44,-16],[49,-14],[50,-18],[47,-24],[45,-25],[44,-20]] },
  { id: "europe", label: "Europe", labelEs: "Europa", labelAt: [18, 52], points: [
    [-9,44],[-2,44],[-1,46],[-5,48],[-2,50],[2,51],[5,53],[8,55],[8,57],[10,59],[5,59],[5,61],[8,63],
    [12,66],[18,69],[25,71],[31,70],[36,66],[42,66],[48,68],[55,68],[60,69],[55,60],[50,55],[42,52],
    [36,50],[30,50],[28,46],[24,42],[23,40],[22,37],[19,40],[16,38],[18,40],[14,45],[12,46],[10,44],
    [7,44],[3,43],[0,39],[-2,37],[-6,36],[-9,37]] },
  { id: "britain", label: "UK", labelEs: "Reino Unido", labelAt: [-3, 54], points: [
    [-5,50],[-3,53],[-5,55],[-3,58],[-1,57],[0,54],[1,51]] },
  { id: "asia", label: "Asia", labelEs: "Asia", labelAt: [88, 50], points: [
    [28,41],[33,42],[41,41],[48,42],[50,45],[47,47],[52,51],[60,55],[60,69],[70,72],[80,73],[90,75],
    [100,77],[110,74],[120,73],[130,72],[140,72],[150,70],[160,70],[170,67],[178,66],[178,64],[162,60],
    [158,52],[156,51],[142,50],[141,45],[138,38],[135,35],[129,33],[126,38],[122,38],[120,32],[122,28],
    [115,23],[108,16],[109,12],[104,8],[100,6],[98,10],[97,16],[92,16],[91,22],[88,22],[86,20],[80,15],
    [77,8],[72,20],[66,25],[61,25],[57,27],[52,29],[50,29],[48,30],[50,26],[55,24],[59,22],[55,17],
    [45,12],[43,12],[39,21],[35,28],[34,31],[36,36],[30,36],[27,37]] },
  { id: "japan", label: "Japan", labelEs: "Japón", labelAt: [138, 38], points: [
    [130,31],[133,34],[137,35],[140,36],[141,40],[142,44],[140,45],[139,38],[135,34],[131,33]] },
  { id: "sumatra", label: "Sumatra", labelEs: "Sumatra", labelAt: [101, 0], points: [
    [95,5],[100,0],[104,-3],[106,-6],[102,-4],[97,2]] },
  { id: "borneo", label: "Borneo", labelEs: "Borneo", labelAt: [114, 1], points: [
    [109,1],[113,4],[117,6],[119,2],[117,-2],[110,-3]] },
  { id: "philippines", label: "Philippines", labelEs: "Filipinas", labelAt: [121, 13], points: [
    [120,18],[122,16],[121,13],[122,10],[120,13]] },
  { id: "java", label: "Java", labelEs: "Java", labelAt: [110, -7], points: [
    [105,-6],[110,-7],[114,-8],[114,-9],[106,-8]] },
  { id: "new-guinea", label: "New Guinea", labelEs: "Nueva Guinea", labelAt: [141, -4], points: [
    [131,-1],[136,-2],[141,-3],[146,-6],[150,-9],[147,-9],[142,-8],[137,-7],[132,-4]] },
  { id: "australia", label: "Australia", labelEs: "Australia", labelAt: [134, -25], points: [
    [113,-22],[114,-28],[115,-34],[118,-35],[124,-33],[130,-32],[135,-35],[138,-36],[140,-38],[145,-38],
    [147,-38],[150,-37],[153,-32],[153,-27],[151,-24],[149,-20],[146,-19],[143,-15],[142,-11],[142,-14],
    [141,-17],[136,-15],[136,-12],[132,-11],[130,-13],[126,-14],[122,-17],[118,-20],[114,-22]] },
  { id: "new-zealand", label: "New Zealand", labelEs: "Nueva Zelanda", labelAt: [172, -42], points: [
    [167,-45],[170,-43],[173,-41],[174,-39],[176,-38],[178,-37],[175,-37],[174,-41],[172,-43],[169,-46]] },
  { id: "antarctica", label: "Antarctica", labelEs: "Antártida", labelAt: [0, -80], points: [
    [-180,-70],[-120,-73],[-60,-70],[0,-72],[60,-70],[120,-72],[180,-70],[180,-90],[-180,-90]] },
];

export interface LandPath { id: string; label: string; labelEs: string; d: string; labelX: number; labelY: number }
export const LAND_PATHS: LandPath[] = CONTINENTS.map(c => {
  const pts = c.points.map(([lon, lat]) => projectMap(lat, lon));
  const d = pts.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join(" ") + " Z";
  const lp = projectMap(c.labelAt[1], c.labelAt[0]);
  return { id: c.id, label: c.label, labelEs: c.labelEs, d, labelX: lp.x, labelY: lp.y };
});
export const LAND_POINT_COUNT = CONTINENTS.reduce((n, c) => n + c.points.length, 0);

/** Arc between two map pins (already in 100x50 map coords). */
export function mapArc(a: { x: number; y: number }, b: { x: number; y: number }): string {
  const mx = (a.x + b.x) / 2, my = Math.min(a.y, b.y) - Math.max(2.5, Math.abs(b.x - a.x) * 0.22);
  return `M ${a.x.toFixed(2)} ${a.y.toFixed(2)} Q ${mx.toFixed(2)} ${Math.max(0.5, my).toFixed(2)} ${b.x.toFixed(2)} ${b.y.toFixed(2)}`;
}

// v0.7.6 premium dotted landmass (Mullvad-style): dot grid clipped to the
// same continent polygons — no cartoon filled continents, no blue ocean.
function inPoly(lon: number, lat: number, pts: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
export const LAND_DOTS: { x: number; y: number }[] = (() => {
  const dots: { x: number; y: number }[] = [];
  for (let lat = 78; lat >= -58; lat -= 2.8)
    for (let lon = -178; lon <= 178; lon += 2.8)
      if (CONTINENTS.some(c => c.id !== "antarctica" && inPoly(lon, lat, c.points)))
        dots.push(projectMap(lat, lon));
  return dots;
})();
