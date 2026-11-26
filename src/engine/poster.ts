import type { VerdictEvaluation } from './types';

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let current = '';
  for (const ch of text) {
    const test = current + ch;
    if (ctx.measureText(test).width > maxWidth && current.length > 0) {
      lines.push(current);
      current = ch;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export function downloadVerdictPoster(verdict: VerdictEvaluation): void {
  const width = 1080;
  const height = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#090c12';
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
  ctx.lineWidth = 1;
  for (let x = 0; x < width; x += 36) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  for (let y = 0; y < height; y += 36) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(245, 158, 11, 0.55)';
  ctx.lineWidth = 3;
  ctx.strokeRect(42, 42, width - 84, height - 84);

  ctx.fillStyle = '#f59e0b';
  ctx.font = 'bold 26px "Inter", "Microsoft YaHei", sans-serif';
  ctx.fillText(`ALIBI FRACTURE // ${verdict.caseNumber} // 结案档案`, 84, 116);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 50px "Inter", "Microsoft YaHei", sans-serif';
  ctx.fillText('证词裂隙：AI 嫌疑人审讯局', 84, 186);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '26px "Inter", "Microsoft YaHei", sans-serif';
  ctx.fillText(verdict.caseTitle, 84, 232);

  const gradeColor =
    verdict.grade === 'S' ? '#10b981' : verdict.grade === 'A' ? '#38bdf8' : verdict.grade === 'B' ? '#f59e0b' : '#f43f5e';
  ctx.save();
  ctx.translate(880, 210);
  ctx.rotate(-0.14);
  ctx.strokeStyle = gradeColor;
  ctx.lineWidth = 6;
  ctx.strokeRect(-92, -74, 184, 148);
  ctx.fillStyle = gradeColor;
  ctx.font = 'bold 92px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(verdict.grade, 0, 26);
  ctx.font = 'bold 22px monospace';
  ctx.fillText(`SCORE ${verdict.score}`, 0, 60);
  ctx.restore();
  ctx.textAlign = 'left';

  ctx.strokeStyle = gradeColor;
  ctx.lineWidth = 3;
  ctx.beginPath();
  const baseY = 330;
  for (let x = 84; x <= width - 84; x += 6) {
    const t = (x - 84) % 140;
    let dy = 0;
    if (t > 48 && t < 58) dy = -14;
    else if (t >= 58 && t < 66) dy = 18;
    else if (t >= 66 && t < 76) dy = -56;
    else if (t >= 76 && t < 86) dy = 28;
    else if (t >= 86 && t < 102) dy = -10;
    if (x === 84) ctx.moveTo(x, baseY + dy);
    else ctx.lineTo(x, baseY + dy);
  }
  ctx.stroke();

  ctx.fillStyle = 'rgba(16, 22, 34, 0.94)';
  ctx.fillRect(84, 396, width - 168, 110);
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
  ctx.lineWidth = 2;
  ctx.strokeRect(84, 396, width - 168, 110);
  ctx.fillStyle = '#fef3c7';
  ctx.font = 'bold 34px "Inter", "Microsoft YaHei", sans-serif';
  ctx.fillText(verdict.headline, 114, 464);

  const shortHide =
    verdict.hidingSpotAnswerLabel.length > 9
      ? `${verdict.hidingSpotAnswerLabel.slice(0, 9)}…`
      : verdict.hidingSpotAnswerLabel;

  const cards = [
    { label: '锁定主谋', value: verdict.culpritCorrect ? `✓ ${verdict.culpritAnswerLabel}` : '✗ 未命中', ok: verdict.culpritCorrect },
    { label: '赃物藏匿点', value: verdict.hidingSpotCorrect ? `✓ ${shortHide}` : '✗ 未命中', ok: verdict.hidingSpotCorrect },
    { label: '共犯/内应', value: verdict.accompliceCorrect ? `✓ ${verdict.accompliceAnswerLabel.split('（')[0]}` : '✗ 未命中', ok: verdict.accompliceCorrect },
    { label: '击穿裂隙', value: `${verdict.fracturesFound} 处`, ok: verdict.fracturesFound >= 2 },
    { label: '解锁证物', value: `${verdict.evidenceUnlocked} / ${verdict.evidenceTotal}`, ok: verdict.evidenceUnlocked >= verdict.evidenceTotal - 2 },
    { label: '消耗行动点', value: `${verdict.turnsUsed} / ${verdict.maxTurns}`, ok: verdict.lawyeredCount === 0 },
  ];

  cards.forEach((card, idx) => {
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    const x = 84 + col * 310;
    const y = 548 + row * 136;
    ctx.fillStyle = '#111827';
    ctx.fillRect(x, y, 290, 116);
    ctx.strokeStyle = card.ok ? 'rgba(16, 185, 129, 0.45)' : 'rgba(244, 63, 94, 0.45)';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, 290, 116);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '22px "Inter", "Microsoft YaHei", sans-serif';
    ctx.fillText(card.label, x + 22, y + 42);
    ctx.fillStyle = card.ok ? '#34d399' : '#fb7185';
    ctx.font = 'bold 28px "Inter", "Microsoft YaHei", sans-serif';
    ctx.fillText(card.value, x + 22, y + 88);
  });

  ctx.fillStyle = '#f59e0b';
  ctx.font = 'bold 28px "Inter", "Microsoft YaHei", sans-serif';
  ctx.fillText('案件真相图谱复盘', 84, 886);

  ctx.fillStyle = '#e2e8f0';
  ctx.font = '26px "Inter", "Microsoft YaHei", sans-serif';
  const lines = wrapLines(ctx, verdict.summary, width - 168);
  lines.forEach((line, i) => {
    ctx.fillText(line, 84, 938 + i * 44);
  });

  ctx.fillStyle = '#64748b';
  ctx.font = '22px monospace';
  ctx.fillText('AI+∞ 开发者创作大赛第三期 · AI造游戏 ｜ 多Agent记忆隔离 × 量化心理状态机', 84, height - 76);

  const link = document.createElement('a');
  link.download = `alibi-fracture-${verdict.caseNumber}-${verdict.grade}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}
