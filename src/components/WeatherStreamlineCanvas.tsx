import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import { WEATHER_MAP_BOUNDS, WEATHER_FLOW_BOUNDS } from '../data/weatherGrid';
import { sampleWeatherSignal, weatherSignalPresentation, type WeatherSignalSample } from '../utils/weatherSignals';
import {
  SpatialWeatherGridPoint,
  WeatherOverlayMode,
  AirframeLimitPreset,
  InstallationOrAirport,
} from '../types/radar';
import {
  evaluateGridPointStatus,
  CorridorLightningBypassAssessment,
  gridPointUsableForLayer,
} from '../services/multiModelWeatherService';

interface WeatherStreamlineCanvasProps {
  map: L.Map | null;
  gridPoints: SpatialWeatherGridPoint[];
  overlayMode: WeatherOverlayMode;
  preset: AirframeLimitPreset;
  activeFacility?: InstallationOrAirport;
  shoreBaseFacility?: InstallationOrAirport;
  corridorAssessment?: CorridorLightningBypassAssessment | null;
  cleanMapMode?: boolean;
}

interface Particle {
  lat: number;
  lon: number;
  age: number;
  maxAge: number;
}

const PARTICLE_COUNT = 650;

/** One grid node's contribution to the overlay, worked out once per redraw set-up. */
interface GridSample {
  lat: number;
  lon: number;
  u: number;
  v: number;
  scalar: number;
  r: number;
  g: number;
  b: number;
  a: number;
}

interface PreparedGrid {
  samples: GridSample[];
  signals: WeatherSignalSample[];
  maxDistSq: number;
  eps: number;
  cubic: boolean;
}

interface GridInterpolation {
  u: number;
  v: number;
  scalar: number;
  r: number;
  g: number;
  b: number;
  a: number;
}

const EMPTY_INTERPOLATION: GridInterpolation = { u: 0, v: 0, scalar: 0, r: 0, g: 0, b: 0, a: 0 };

/**
 * Works out each grid node's wind/wave vector, colour and strength once. The overlay samples the
 * grid for every heatmap cell and every streamline particle on every frame, so doing this per
 * sample (including the full flight-limit check for the Flight Status Map) made each redraw take
 * hundreds of milliseconds and the overlay fell behind the map while panning and zooming.
 */
function prepareGrid(
  gridPoints: SpatialWeatherGridPoint[],
  overlayMode: WeatherOverlayMode,
  preset: AirframeLimitPreset
): PreparedGrid {
  const samples: GridSample[] = [];
  const signals: WeatherSignalSample[] = [];
  for (let i = 0; i < gridPoints.length; i++) {
    const pt = gridPoints[i];
    // Skip points missing this layer's own inputs (never blend in placeholder values), and land
    // points on the wave layer
    if (!gridPointUsableForLayer(pt, overlayMode)) continue;
    if (overlayMode === 'wave_swell' && pt.waveHeightM === null) continue;

    // Determine U/V wind or wave vector for this grid node
    let windSpd = pt.windSpeed10mKts;
    let windDir = pt.windDir10mDeg;
    if (overlayMode === 'wind_950hpa' || overlayMode === 'triggered_lightning') {
      windSpd = pt.windSpeed950hPaKts;
      windDir = pt.windDir950hPaDeg;
    } else if (overlayMode === 'wind_850hpa') {
      windSpd = pt.windSpeed850hPaKts;
      windDir = pt.windDir850hPaDeg;
    } else if (overlayMode === 'wave_swell') {
      windSpd = Math.max(8, (pt.waveHeightM ?? 0) * 7);
      windDir = pt.waveDirDeg ?? pt.windDir10mDeg;
    }

    // Meteorological wind direction is FROM (degrees clockwise from North).
    // Convert to flow vector direction (TO):
    const flowRad = ((windDir + 180) * Math.PI) / 180;
    const u = Math.sin(flowRad) * windSpd; // Eastward component
    const v = Math.cos(flowRad) * windSpd; // Northward component

    // Determine colour for this point based on active overlay mode
    let r = 16;
    let g = 185;
    let b = 129;
    let ptAlpha = 0.24;
    let scalar = windSpd;

    if (overlayMode === 'go_nogo_matrix') {
      const status = evaluateGridPointStatus(pt, preset);
      if (status === 'HOLD') {
        r = 239;
        g = 68;
        b = 68; // Crimson NO-GO
        scalar = 50;
      } else if (status === 'CAUTION') {
        r = 245;
        g = 158;
        b = 11; // Amber CAUTION
        scalar = 35;
      } else {
        r = 16;
        g = 185;
        b = 129; // Emerald GO
        scalar = 18;
      }
    } else if (overlayMode === 'triggered_lightning') {
      const signal = weatherSignalPresentation(pt);
      [r, g, b] = signal.rgb;
      ptAlpha = signal.opacity;
      signals.push({ lat: pt.lat, lon: pt.lon, kind: signal.kind, opacity: signal.opacity });
      scalar = signal.risk === 'HIGH' ? 52 : signal.risk === 'MODERATE' ? 36 : 16;
    } else if (
      overlayMode === 'wind_surface' ||
      overlayMode === 'wind_950hpa' ||
      overlayMode === 'wind_850hpa'
    ) {
      scalar = windSpd;
      if (windSpd >= 48) {
        r = 239;
        g = 68;
        b = 68; // Gale/Storm Crimson
      } else if (windSpd >= 34) {
        r = 245;
        g = 158;
        b = 11; // Near-Gale Amber
      } else if (windSpd >= 20) {
        r = 56;
        g = 189;
        b = 248; // Moderate Sky Blue
      } else {
        r = 16;
        g = 185;
        b = 129; // Calm Emerald
      }
    } else if (overlayMode === 'wave_swell') {
      const hs = pt.waveHeightM ?? 0;
      scalar = hs;
      if (hs >= 5.0) {
        r = 239;
        g = 68;
        b = 68;
      } else if (hs >= 3.2) {
        r = 245;
        g = 158;
        b = 11;
      } else if (hs >= 1.5) {
        r = 56;
        g = 189;
        b = 248;
      } else {
        r = 20;
        g = 184;
        b = 166;
      }
    } else if (overlayMode === 'freezing_icing') {
      scalar = pt.freezingLevelFt;
      if (pt.freezingLevelFt <= 2500) {
        r = 168;
        g = 85;
        b = 247; // Severe Rotor Icing Purple/Crimson
      } else if (pt.freezingLevelFt <= 4500) {
        r = 56;
        g = 189;
        b = 248; // Moderate Icing Cyan
      } else {
        r = 16;
        g = 185;
        b = 129; // Safe above transit altitude
      }
    }

    samples.push({ lat: pt.lat, lon: pt.lon, u, v, scalar, r, g, b, a: ptAlpha });
  }
  return {
    samples,
    signals,
    maxDistSq: overlayMode === 'triggered_lightning' ? 2.8 : 16,
    eps: overlayMode === 'triggered_lightning' ? 0.008 : 0.04,
    cubic: overlayMode === 'triggered_lightning',
  };
}

/**
 * Inverse-distance weighted interpolation across the live UK/North Sea weather grid.
 */
function interpolateGrid(lat: number, lon: number, grid: PreparedGrid): GridInterpolation {
  const { samples, maxDistSq, eps, cubic } = grid;
  if (samples.length === 0) return EMPTY_INTERPOLATION;

  let weightSum = 0;
  let uSum = 0;
  let vSum = 0;
  let scalarSum = 0;
  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  let aSum = 0;

  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    const dLat = lat - s.lat;
    const dLon = (lon - s.lon) * 0.56; // cos(57 deg) aspect correction
    const rawDistSq = dLat * dLat + dLon * dLon;
    if (rawDistSq > maxDistSq) continue;
    const distSq = rawDistSq + eps;
    const w = cubic ? 1 / (distSq * distSq * distSq) : 1 / (distSq * distSq);

    weightSum += w;
    uSum += s.u * w;
    vSum += s.v * w;
    scalarSum += s.scalar * w;
    rSum += s.r * w;
    gSum += s.g * w;
    bSum += s.b * w;
    aSum += s.a * w;
  }

  if (weightSum === 0) return EMPTY_INTERPOLATION;
  const signal = cubic ? sampleWeatherSignal(lat, lon, grid.signals) : null;

  return {
    u: uSum / weightSum,
    v: vSum / weightSum,
    scalar: scalarSum / weightSum,
    // Event colours stay categorical; competing types fade through transparency.
    r: signal ? signal.r : Math.round(rSum / weightSum),
    g: signal ? signal.g : Math.round(gSum / weightSum),
    b: signal ? signal.b : Math.round(bSum / weightSum),
    a: signal ? signal.a : aSum / weightSum,
  };
}

function drawPillLabel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  bgColor: string,
  borderColor: string,
  textColor: string
) {
  ctx.save();
  ctx.font = 'bold 10px "JetBrains Mono", monospace';
  const metrics = ctx.measureText(text);
  const padX = 7;
  const boxW = metrics.width + padX * 2;
  const boxH = 19;
  const left = x - boxW / 2;
  const top = y - boxH / 2;

  ctx.fillStyle = bgColor;
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.roundRect(left, top, boxW, boxH, 5);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = textColor;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y + 0.5);
  ctx.restore();
}

export const WeatherStreamlineCanvas: React.FC<WeatherStreamlineCanvasProps> = ({
  map,
  gridPoints,
  overlayMode,
  preset,
  activeFacility,
  shoreBaseFacility,
  corridorAssessment,
  cleanMapMode = false,
}) => {
  const heatmapCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const particleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const particlesRef = useRef<Particle[]>([]);
  const animFrameRef = useRef<number | null>(null);
  const layerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!map || overlayMode === 'off' || gridPoints.length === 0) {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      return;
    }

    const heatCanvas = heatmapCanvasRef.current;
    const partCanvas = particleCanvasRef.current;
    if (!heatCanvas || !partCanvas) return;

    const heatCtx = heatCanvas.getContext('2d');
    const partCtx = partCanvas.getContext('2d');
    if (!heatCtx || !partCtx) return;

    const preparedGrid = prepareGrid(gridPoints, overlayMode, preset);

    const drawTriggeredLightningAnnotations = () => {
      if (overlayMode !== 'triggered_lightning') return;
      const suppressCanvasTextLabels = Boolean(cleanMapMode) || heatCanvas.width < 640;
      const nodeLabelBounds: Array<{left:number;right:number;top:number;bottom:number}> = [];

      // 1. Label each forecast category explicitly; generic showers are not triggered lightning.
      for (const pt of gridPoints) {
        const risk = pt.lightningRisk || 'LOW';
        if (risk === 'LOW') continue;
        if (!gridPointUsableForLayer(pt, 'triggered_lightning')) continue;

        const screenPt = map.latLngToContainerPoint([pt.lat, pt.lon]);
        if (
          screenPt.x < -60 ||
          screenPt.x > heatCanvas.width + 60 ||
          screenPt.y < -60 ||
          screenPt.y > heatCanvas.height + 60
        ) {
          continue;
        }

        const isHigh = risk === 'HIGH';
        const signal = weatherSignalPresentation(pt);
        const radius = isHigh ? 34 : 26;

        heatCtx.save();
        heatCtx.beginPath();
        heatCtx.arc(screenPt.x, screenPt.y, radius, 0, Math.PI * 2);
        heatCtx.fillStyle = `rgba(${signal.rgb.join(',')},${isHigh ? 0.24 : 0.16})`;
        heatCtx.fill();
        heatCtx.setLineDash([...signal.dash]);
        heatCtx.lineWidth = isHigh ? 1.8 : 1.4;
        heatCtx.strokeStyle = signal.colour;
        heatCtx.stroke();
        heatCtx.restore();

        if (!suppressCanvasTextLabels) {
          const precipTag =
            typeof pt.precipMmHr === 'number' && pt.precipMmHr > 0
              ? ` · ${pt.precipMmHr}mm/h`
              : '';
          const label = `${signal.shortLabel} · ${signal.severity} (est.)${signal.kind === 'triggered' ? ` · 0°C ${pt.freezingLevelFt}ft` : ''}${precipTag}`;
          heatCtx.font = 'bold 10px "JetBrains Mono", monospace';
          const halfWidth = (heatCtx.measureText(label).width + 18) / 2;
          const box = { left:screenPt.x-halfWidth, right:screenPt.x+halfWidth, top:screenPt.y-12, bottom:screenPt.y+12 };
          if (box.left < 0 || box.right > heatCanvas.width || box.top < 0 || box.bottom > heatCanvas.height ||
            nodeLabelBounds.some(other => box.left < other.right && box.right > other.left && box.top < other.bottom && box.bottom > other.top)) continue;
          nodeLabelBounds.push(box);

          drawPillLabel(
            heatCtx,
            screenPt.x,
            screenPt.y,
            label,
            'rgba(15, 23, 42, 0.94)',
            signal.colour,
            '#f1f5f9'
          );
        }
      }

      // 2. Draw Shore Base -> Rig track and, when route samples are loaded, the 18 NM detours
      if (
        activeFacility &&
        shoreBaseFacility &&
        corridorAssessment &&
        activeFacility.id !== shoreBaseFacility.id
      ) {
        const assessment = corridorAssessment;
        const pBase = map.latLngToContainerPoint([shoreBaseFacility.lat, shoreBaseFacility.lon]);
        const pRig = map.latLngToContainerPoint([activeFacility.lat, activeFacility.lon]);
        const pDirectMid = map.latLngToContainerPoint([
          assessment.directMidpoint.lat,
          assessment.directMidpoint.lon,
        ]);
        const pLeftMid = map.latLngToContainerPoint([
          assessment.leftMidpoint.lat,
          assessment.leftMidpoint.lon,
        ]);
        const pRightMid = map.latLngToContainerPoint([
          assessment.rightMidpoint.lat,
          assessment.rightMidpoint.lon,
        ]);
        const riskColour = (r: 'LOW' | 'MODERATE' | 'HIGH') =>
          r === 'LOW' ? '#10b981' : r === 'MODERATE' ? '#f59e0b' : '#f43f5e';

        // Direct track
        heatCtx.save();
        heatCtx.beginPath();
        heatCtx.moveTo(pBase.x, pBase.y);
        heatCtx.lineTo(pRig.x, pRig.y);
        heatCtx.strokeStyle = riskColour(assessment.directRisk);
        heatCtx.lineWidth = assessment.directRisk === 'LOW' ? 2.8 : 2.4;
        heatCtx.setLineDash(assessment.directRisk === 'LOW' ? [8, 5] : [5, 5]);
        heatCtx.stroke();
        heatCtx.restore();

        if (!suppressCanvasTextLabels) {
          drawPillLabel(
            heatCtx,
            pDirectMid.x,
            pDirectMid.y - 12,
            assessment.directRisk === 'LOW'
              ? `✓ ${shoreBaseFacility.code} → ${activeFacility.code} DIRECT: NO RISK FORECAST (EST.)`
              : `⚡ DIRECT TRACK: ${assessment.directRisk} RISK (EST.)`,
            assessment.directRisk === 'LOW'
              ? 'rgba(6, 78, 59, 0.92)'
              : assessment.directRisk === 'HIGH'
              ? 'rgba(136, 19, 55, 0.94)'
              : 'rgba(120, 53, 15, 0.94)',
            riskColour(assessment.directRisk),
            '#ffffff'
          );
        }

        // Detours are only drawn when the model was sampled along them (route_samples)
        if (assessment.directRisk !== 'LOW' && assessment.dataSource === 'route_samples') {
          const sides: Array<{
            pt: { x: number; y: number };
            risk: 'LOW' | 'MODERATE' | 'HIGH' | null;
            label: string;
            recommended: boolean;
          }> = [
            {
              pt: pLeftMid,
              risk: assessment.leftBypassRisk,
              label: assessment.leftSideLabel,
              recommended: assessment.recommendedRoute === 'BYPASS_LEFT',
            },
            {
              pt: pRightMid,
              risk: assessment.rightBypassRisk,
              label: assessment.rightSideLabel,
              recommended: assessment.recommendedRoute === 'BYPASS_RIGHT',
            },
          ];
          for (const side of sides) {
            if (!side.risk) continue;
            heatCtx.save();
            heatCtx.beginPath();
            heatCtx.moveTo(pBase.x, pBase.y);
            heatCtx.lineTo(side.pt.x, side.pt.y);
            heatCtx.lineTo(pRig.x, pRig.y);
            heatCtx.strokeStyle = riskColour(side.risk);
            heatCtx.globalAlpha = side.recommended ? 1 : 0.5;
            heatCtx.lineWidth = side.recommended ? 3.0 : 1.5;
            heatCtx.setLineDash([9, 4]);
            heatCtx.stroke();
            heatCtx.restore();
            if (!suppressCanvasTextLabels) {
              drawPillLabel(
                heatCtx,
                side.pt.x,
                side.pt.y,
                `${side.recommended ? '✓ ' : ''}${assessment.offsetNm} NM ${side.label.toUpperCase()} DETOUR: ${
                  side.risk === 'LOW' ? 'LOOKS CLEAR' : side.risk
                } (EST.)`,
                side.risk === 'LOW' ? 'rgba(6, 78, 59, 0.94)' : 'rgba(15, 23, 42, 0.94)',
                riskColour(side.risk),
                '#ffffff'
              );
            }
          }
        }
      }
    };

    const resizeAndRenderHeatmap = () => {
      const size = map.getSize();
      heatCanvas.width = size.x;
      heatCanvas.height = size.y;
      partCanvas.width = size.x;
      partCanvas.height = size.y;

      // Smaller display pixels soften the categorical mask; the forecast grid is unchanged.
      const scale = overlayMode === 'triggered_lightning' ? 6 : 14;
      const w = Math.max(1, Math.ceil(size.x / scale));
      const h = Math.max(1, Math.ceil(size.y / scale));
      const offscreen = document.createElement('canvas');
      offscreen.width = w;
      offscreen.height = h;
      const offCtx = offscreen.getContext('2d');
      if (!offCtx) return;

      const imgData = offCtx.createImageData(w, h);
      const data = imgData.data;

      for (let py = 0; py < h; py++) {
        for (let px = 0; px < w; px++) {
          const containerPt = L.point(px * scale + scale / 2, py * scale + scale / 2);
          const latLng = map.containerPointToLatLng(containerPt);

          const idx = (py * w + px) * 4;
          // Shared display bounds include western Ireland, backed by the southern grid rows.
          if (
            latLng.lat < WEATHER_MAP_BOUNDS.south ||
            latLng.lat > WEATHER_MAP_BOUNDS.north ||
            latLng.lng < WEATHER_MAP_BOUNDS.west ||
            latLng.lng > WEATHER_MAP_BOUNDS.east
          ) {
            data[idx + 3] = 0;
            continue;
          }

          const interp = interpolateGrid(latLng.lat, latLng.lng, preparedGrid);
          data[idx] = interp.r;
          data[idx + 1] = interp.g;
          data[idx + 2] = interp.b;
          data[idx + 3] = Math.round(interp.a * 255);
        }
      }

      offCtx.putImageData(imgData, 0, 0);
      heatCtx.clearRect(0, 0, size.x, size.y);
      heatCtx.imageSmoothingEnabled = true;
      heatCtx.imageSmoothingQuality = 'high';
      heatCtx.drawImage(offscreen, 0, 0, w, h, 0, 0, size.x, size.y);

      drawTriggeredLightningAnnotations();
    };

    // Fill the same supported area, including Ireland's Atlantic coast.
    const spawnParticle = (): Particle => ({
      lat: WEATHER_FLOW_BOUNDS.south + Math.random() * (WEATHER_FLOW_BOUNDS.north - WEATHER_FLOW_BOUNDS.south),
      lon: WEATHER_FLOW_BOUNDS.west + Math.random() * (WEATHER_FLOW_BOUNDS.east - WEATHER_FLOW_BOUNDS.west),
      age: Math.floor(Math.random() * 90),
      maxAge: 75 + Math.floor(Math.random() * 55),
    });

    if (particlesRef.current.length === 0) {
      particlesRef.current = Array.from({ length: PARTICLE_COUNT }, spawnParticle);
    }

    resizeAndRenderHeatmap();

    // Keep the overlay locked to the map:
    // - while dragging or pinch-zooming, Leaflet fires move/zoom continuously, so redraw on the
    //   next animation frame (at most once per frame);
    // - for animated zooms (double tap, +/- buttons, end of a pinch), Leaflet slides the map with
    //   a CSS transform and fires no move events, so apply the same transform to the overlay and
    //   redraw at the new view when the animation ends.
    let redrawFrame: number | null = null;
    let zoomAnimating = false;
    const layer = layerRef.current;
    const clearZoomTransform = () => {
      if (!layer) return;
      layer.style.transition = '';
      layer.style.transform = '';
    };
    const redrawNow = () => {
      redrawFrame = null;
      partCtx.clearRect(0, 0, partCanvas.width, partCanvas.height);
      resizeAndRenderHeatmap();
    };
    const scheduleRedraw = () => {
      if (zoomAnimating) return;
      if (redrawFrame === null) redrawFrame = requestAnimationFrame(redrawNow);
    };
    const handleZoomAnim = (e: L.ZoomAnimEvent) => {
      if (!layer) return;
      zoomAnimating = true;
      const size = map.getSize();
      const scale = map.getZoomScale(e.zoom, map.getZoom());
      // Where the overlay's top-left corner will be once the map reaches the new view
      const topLeft = map.containerPointToLatLng([0, 0]);
      const newTopLeft = map
        .project(topLeft, e.zoom)
        .subtract(map.project(e.center, e.zoom))
        .add(size.divideBy(2));
      layer.style.transformOrigin = '0 0';
      layer.style.transition = 'transform 0.25s cubic-bezier(0,0,0.25,1)';
      layer.style.transform = `translate(${newTopLeft.x}px, ${newTopLeft.y}px) scale(${scale})`;
    };
    const handleMoveEnd = () => {
      zoomAnimating = false;
      clearZoomTransform();
      if (redrawFrame !== null) cancelAnimationFrame(redrawFrame);
      redrawNow();
    };

    map.on('move zoom', scheduleRedraw);
    map.on('zoomanim', handleZoomAnim as L.LeafletEventHandlerFn);
    map.on('moveend zoomend resize', handleMoveEnd);

    const animateParticles = () => {
      if (zoomAnimating) {
        animFrameRef.current = requestAnimationFrame(animateParticles);
        return;
      }
      // Fade previous frame slightly to create smooth glowing streamline trails
      partCtx.globalCompositeOperation = 'destination-in';
      partCtx.fillStyle = 'rgba(0, 0, 0, 0.91)';
      partCtx.fillRect(0, 0, partCanvas.width, partCanvas.height);
      partCtx.globalCompositeOperation = 'source-over';

      const zoom = map.getZoom();
      const speedFactor = 0.00028 * Math.pow(0.82, zoom - 6);

      const particles = particlesRef.current;
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        if (
          p.age >= p.maxAge ||
          p.lat < WEATHER_FLOW_BOUNDS.south ||
          p.lat > WEATHER_FLOW_BOUNDS.north ||
          p.lon < WEATHER_FLOW_BOUNDS.west ||
          p.lon > WEATHER_FLOW_BOUNDS.east
        ) {
          particles[i] = spawnParticle();
          particles[i].age = 0;
          continue;
        }

        const interp = interpolateGrid(p.lat, p.lon, preparedGrid);
        if (interp.a === 0) {
          p.age = p.maxAge;
          continue;
        }

        const prevPt = map.latLngToContainerPoint([p.lat, p.lon]);
        const nextLat = p.lat + interp.v * speedFactor;
        const nextLon = p.lon + (interp.u * speedFactor) / 0.56;
        const nextPt = map.latLngToContainerPoint([nextLat, nextLon]);

        p.lat = nextLat;
        p.lon = nextLon;
        p.age++;

        partCtx.beginPath();
        partCtx.moveTo(prevPt.x, prevPt.y);
        partCtx.lineTo(nextPt.x, nextPt.y);
        partCtx.strokeStyle = overlayMode === 'triggered_lightning' ? `rgba(${interp.r},${interp.g},${interp.b},0.92)` : `rgba(${Math.min(255, interp.r + 70)}, ${Math.min(
          255,
          interp.g + 70
        )}, ${Math.min(255, interp.b + 70)}, 0.92)`;
        partCtx.lineWidth = interp.scalar >= 30 ? 2.4 : 1.8;
        partCtx.stroke();
      }

      animFrameRef.current = requestAnimationFrame(animateParticles);
    };

    animFrameRef.current = requestAnimationFrame(animateParticles);

    return () => {
      map.off('move zoom', scheduleRedraw);
      map.off('zoomanim', handleZoomAnim as L.LeafletEventHandlerFn);
      map.off('moveend zoomend resize', handleMoveEnd);
      if (redrawFrame !== null) cancelAnimationFrame(redrawFrame);
      clearZoomTransform();
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    };
  }, [map, gridPoints, overlayMode, preset, activeFacility, shoreBaseFacility, corridorAssessment, cleanMapMode]);

  if (overlayMode === 'off') return null;

  return (
    <div ref={layerRef} className="pointer-events-none absolute inset-0 z-[350] overflow-hidden">
      <canvas
        ref={heatmapCanvasRef}
        data-weather-canvas="heatmap"
        aria-label="Estimated weather shading; see the weather event key for types"
        className="absolute inset-0 w-full h-full mix-blend-screen"
      />
      <canvas
        ref={particleCanvasRef}
        data-weather-canvas="flow"
        aria-hidden="true"
        className="absolute inset-0 w-full h-full"
      />
    </div>
  );
};

