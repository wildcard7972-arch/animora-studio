import { db } from '../core/db.js';
import { downloadBlob } from '../core/utils.js';

export async function assembleAndDownloadEpisode(project, preferredExt = 'webm') {
  const rendered = await db.getRenderedShotsForProject(project.id);
  if (!rendered.length) {
    throw new Error('No rendered shot segments found. Render shots first.');
  }

  const shotOrder = new Map((project.shots || []).map((s, idx) => [s.id, idx]));
  rendered.sort((a, b) => (shotOrder.get(a.shotId) ?? 9999) - (shotOrder.get(b.shotId) ?? 9999));

  const mime = rendered[0].mimeType || (preferredExt === 'mp4' ? 'video/mp4' : 'video/webm');
  const ext = mime.includes('mp4') ? 'mp4' : 'webm';
  const blobs = rendered.map((r) => r.blob);
  const assembled = new Blob(blobs, { type: mime });
  const safeName = (project.name || 'animora-episode').replace(/[^a-z0-9_-]+/gi, '_').toLowerCase();

  downloadBlob(assembled, `${safeName}.${ext}`);
  return { size: assembled.size, shotCount: rendered.length, ext, mime };
}

export function exportProjectJSON(project) {
  const safeName = (project.name || 'animora-project').replace(/[^a-z0-9_-]+/gi, '_').toLowerCase();
  const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' });
  downloadBlob(blob, `${safeName}.animora.json`);
}

export async function exportFullBackupJSON() {
  const backup = await db.exportFullBackup();
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
  downloadBlob(blob, `animora-studio-backup-${new Date().toISOString().slice(0, 10)}.json`);
}

export async function exportViewportGLB(viewport, projectName) {
  const blob = await viewport.exportSceneAsGLB();
  const safeName = (projectName || 'scene').replace(/[^a-z0-9_-]+/gi, '_').toLowerCase();
  downloadBlob(blob, `${safeName}.glb`);
  return blob.size;
}
