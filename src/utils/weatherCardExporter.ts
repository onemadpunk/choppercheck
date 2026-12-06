import {
  AirframeLimitPreset,
  DayFlightWindowSummary,
  FiveModelConsensusSummary,
  InstallationOrAirport,
} from '../types/radar';
import { NearbyBuoyReading, compass8FromBearing } from '../services/offshoreBuoyService';
import { formatCeilingFt } from './solarAndMetUtils';

export interface WeatherCardExportParams {
  facility: InstallationOrAirport;
  shoreBase: InstallationOrAirport;
  preset: AirframeLimitPreset;
  modelName: string;
  daySummaries: DayFlightWindowSummary[];
  consensus?: FiveModelConsensusSummary | null;
  nearestBuoy?: NearbyBuoyReading | null;
  activeWindGustKts?: number | null;
  activeWaveM?: number | null;
  activeCeilingFt?: number | null;
  activeFreezeFt?: number | null;
}

const STATUS_STYLE = {
  GO: { bg: '#0d2e24', border: '#10b981', text: '#6ee7b7', label: 'GO' },
  CAUTION: { bg: '#30230a', border: '#f59e0b', text: '#fde68a', label: 'CAUTION' },
  HOLD: { bg: '#351018', border: '#f43f5e', text: '#fda4af', label: 'HOLD' },
};

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let s = text;
  while (s.length > 3 && ctx.measureText(s + '…').width > maxWidth) {
    s = s.slice(0, -1);
  }
  return s + '…';
}

/**
 * Renders a crisp, phone-ready 1080px-wide dark-mode weather outlook PNG card using only genuine
 * loaded forecast & buoy observations, then opens the native share sheet (WhatsApp / Signal) on
 * mobile or downloads the PNG directly on desktop.
 */
export async function shareOrDownloadWeatherCard(
  params: WeatherCardExportParams
): Promise<'shared' | 'downloaded' | 'failed'> {
  try {
    const {
      facility,
      shoreBase,
      preset,
      modelName,
      daySummaries,
      consensus,
      nearestBuoy,
      activeWindGustKts,
      activeWaveM,
      activeCeilingFt,
      activeFreezeFt,
    } = params;

    const days = daySummaries.slice(0, 7);
    const width = 1080;
    const baseHeight = 520 + days.length * 102 + (nearestBuoy ? 112 : 0) + (consensus ? 86 : 0);
    const height = Math.max(920, baseHeight);

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return 'failed';

    // Background gradient
    const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
    bgGrad.addColorStop(0, '#070b14');
    bgGrad.addColorStop(1, '#0f172a');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    // Subtle top cyan accent bar
    ctx.fillStyle = '#06b6d4';
    ctx.fillRect(0, 0, width, 8);

    const pad = 52;
    let y = 60;

    // Header brand + timestamp
    ctx.font = '700 24px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = '#38bdf8';
    ctx.fillText('CHOPPERCHECK · OFFSHORE FLIGHT WEATHER', pad, y);

    const utcNow = new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
    ctx.font = '600 22px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = '#94a3b8';
    const timeW = ctx.measureText(utcNow).width;
    ctx.fillText(utcNow, width - pad - timeW, y);

    // Rig title
    y += 58;
    ctx.font = '800 46px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(truncateText(ctx, `${facility.shortName} (${facility.code})`, width - pad * 2), pad, y);

    // Subtitle metadata
    y += 38;
    ctx.font = '500 24px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.fillStyle = '#94a3b8';
    const metaLine = `${facility.fieldOperator} · ${facility.assetType} · Base ${shoreBase.code} · ${preset.id} · ${modelName}`;
    ctx.fillText(truncateText(ctx, metaLine, width - pad * 2), pad, y);

    // Current snapshot 4-tile strip
    y += 34;
    const tileGap = 16;
    const tileW = (width - pad * 2 - tileGap * 3) / 4;
    const tileH = 112;
    const tiles = [
      {
        label: 'MAX GUST',
        value: typeof activeWindGustKts === 'number' ? `${activeWindGustKts} kt` : 'No data',
        color: '#38bdf8',
      },
      {
        label: 'WAVE Hs',
        value: typeof activeWaveM === 'number' ? `${activeWaveM.toFixed(1)} m` : 'No sea data',
        color: '#60a5fa',
      },
      {
        label: 'CLOUD BASE',
        value:
          typeof activeCeilingFt === 'number'
            ? activeCeilingFt >= 5000
              ? '5,000+ ft'
              : `${activeCeilingFt} ft`
            : 'No data',
        color: '#e2e8f0',
      },
      {
        label: '0°C FREEZE',
        value: typeof activeFreezeFt === 'number' ? `${activeFreezeFt.toLocaleString()} ft` : 'No data',
        color: '#c084fc',
      },
    ];
    tiles.forEach((tile, idx) => {
      const tx = pad + idx * (tileW + tileGap);
      drawRoundedRect(ctx, tx, y, tileW, tileH, 16);
      ctx.fillStyle = '#131d31';
      ctx.fill();
      ctx.strokeStyle = '#253552';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.font = '700 18px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = '#94a3b8';
      ctx.fillText(tile.label, tx + 18, y + 36);

      ctx.font = '800 30px system-ui, -apple-system, Segoe UI, sans-serif';
      ctx.fillStyle = tile.color;
      ctx.fillText(truncateText(ctx, tile.value, tileW - 32), tx + 18, y + 84);
    });
    y += tileH + 22;

    // 5-model consensus strip if available
    if (consensus) {
      drawRoundedRect(ctx, pad, y, width - pad * 2, 66, 14);
      ctx.fillStyle = '#101a2d';
      ctx.fill();
      ctx.strokeStyle = consensus.isSplit ? '#f59e0b' : '#1e3a5f';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.font = '700 22px system-ui, -apple-system, Segoe UI, sans-serif';
      ctx.fillStyle = consensus.isSplit ? '#fde68a' : '#7dd3fc';
      const cText = `Model Agreement: ${consensus.agreementCount}/${consensus.totalModels} models ${consensus.consensusStatus} · Gust spread ${consensus.gustMinKts}–${consensus.gustMaxKts} kt`;
      ctx.fillText(truncateText(ctx, cText, width - pad * 2 - 36), pad + 20, y + 41);
      y += 86;
    }

    // Live measured buoy strip if available
    if (nearestBuoy) {
      drawRoundedRect(ctx, pad, y, width - pad * 2, 92, 14);
      ctx.fillStyle = '#0c2233';
      ctx.fill();
      ctx.strokeStyle = '#0284c7';
      ctx.lineWidth = 2;
      ctx.stroke();

      const ageMin = Math.max(0, Math.round((Date.now() - nearestBuoy.observedAt) / 60_000));
      const ageTxt = ageMin < 60 ? `${ageMin}m ago` : `${Math.round(ageMin / 60)}h ago`;
      ctx.font = '700 19px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = '#38bdf8';
      ctx.fillText(
        truncateText(
          ctx,
          `LIVE BUOY OBS · ${nearestBuoy.name} (${nearestBuoy.distanceNm} NM ${compass8FromBearing(nearestBuoy.bearingDeg)} · ${ageTxt})`,
          width - pad * 2 - 36
        ),
        pad + 20,
        y + 34
      );

      const obsParts: string[] = [];
      if (nearestBuoy.waveHeightM !== null) {
        obsParts.push(
          `Wave ${nearestBuoy.waveHeightM} m${nearestBuoy.wavePeriodSec ? ` @ ${nearestBuoy.wavePeriodSec}s` : ''}`
        );
      }
      if (nearestBuoy.windSpeedKts !== null) {
        obsParts.push(
          `Wind ${nearestBuoy.windDirDeg !== null ? `${String(nearestBuoy.windDirDeg).padStart(3, '0')}° ` : ''}${nearestBuoy.windSpeedKts} kt`
        );
      }
      if (nearestBuoy.pressureHpa !== null) obsParts.push(`${nearestBuoy.pressureHpa} hPa`);
      if (nearestBuoy.seaTempC !== null) obsParts.push(`Sea ${nearestBuoy.seaTempC}°C`);
      ctx.font = '700 24px system-ui, -apple-system, Segoe UI, sans-serif';
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(
        truncateText(ctx, obsParts.join('  ·  ') || 'Observation received', width - pad * 2 - 36),
        pad + 20,
        y + 72
      );
      y += 112;
    }

    // 7-day section label
    ctx.font = '700 20px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('7-DAY OFFSHORE FLIGHT OUTLOOK', pad, y + 18);
    y += 34;

    // Day rows
    for (const d of days) {
      const st = STATUS_STYLE[d.overallStatus];
      drawRoundedRect(ctx, pad, y, width - pad * 2, 86, 14);
      ctx.fillStyle = st.bg;
      ctx.fill();
      ctx.strokeStyle = st.border;
      ctx.lineWidth = 2;
      ctx.stroke();

      // Day label
      ctx.font = '800 26px system-ui, -apple-system, Segoe UI, sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(`${d.dayNameShort} ${d.dateShort}`, pad + 22, y + 38);

      // Status pill text
      ctx.font = '800 22px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = st.text;
      ctx.fillText(st.label, pad + 22, y + 68);

      // Metrics right side
      const metricsX = pad + 240;
      const metricsLine = [
        d.maxGustKts === null ? 'No gust data' : `Gust ${d.maxGustKts}kt`,
        d.maxWaveM !== null ? `Wave ${d.maxWaveM}m` : 'No sea data',
        `Ceil ${formatCeilingFt(d.minCeilingFt).replace('no low cloud (5,000+ ft)', '5,000+ ft')}`,
      ].join('  ·  ');
      ctx.font = '700 22px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = '#e2e8f0';
      ctx.fillText(truncateText(ctx, metricsLine, width - pad - metricsX - 20), metricsX, y + 36);

      ctx.font = '500 20px system-ui, -apple-system, Segoe UI, sans-serif';
      ctx.fillStyle = '#cbd5e1';
      const reasonLine = d.plainCause
        ? `Main factor: ${d.plainCause}${d.consensusBadge ? ` · ${d.consensusBadge}` : ''}`
        : d.primaryRiskReason;
      ctx.fillText(truncateText(ctx, reasonLine, width - pad - metricsX - 20), metricsX, y + 68);

      y += 100;
    }

    // Footer disclaimer
    ctx.font = '600 20px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.fillStyle = '#64748b';
    ctx.fillText(
      'choppercheck.com · Unofficial weather summary — always check operator & official Met briefings.',
      pad,
      height - 32
    );

    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) return 'failed';

    const safeCode = facility.code.replace(/[^A-Za-z0-9_-]/g, '') || 'rig';
    const fileName = `ChopperCheck-${safeCode}-Outlook.png`;
    const file = new File([blob], fileName, { type: 'image/png' });

    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files: [file] })
    ) {
      try {
        await navigator.share({
          files: [file],
          title: `${facility.shortName} Flight Weather`,
          text: `${facility.shortName} (${facility.code}) 7-day offshore weather outlook — choppercheck.com`,
        });
        return 'shared';
      } catch (err) {
        // User cancelled share dialog — don't also force a download
        if ((err as Error)?.name === 'AbortError') return 'shared';
      }
    }

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5_000);
    return 'downloaded';
  } catch {
    return 'failed';
  }
}
