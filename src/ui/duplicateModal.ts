/**
 * DuplicateModal — interactive modal that lists every duplicate group.
 *
 * Each group shows the kept (first) occurrence plus every later occurrence.
 * Later occurrences carry a checkbox (checked by default = "remove"). The user
 * can un-check any entry they want to keep. Confirming resolves with the full
 * list of selected entries; cancelling resolves with `null`.
 *
 * Selection is based on `setVideoId` (the unique per-occurrence token), so the
 * caller always knows exactly which playlist entries to remove — never by
 * title/artist/duration.
 */

import type { PlaylistTrack } from '../api/types';
import type { DuplicateGroup } from '../playlist/duplicates';

const ICONS = {
  keep: `<svg viewBox="0 0 24 24"><path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/></svg>`,
} as const;

export class DuplicateModal {
  private overlay: HTMLDivElement | null = null;
  // Maps each removable entry's setVideoId -> full track, so confirmation
  // returns complete, type-safe track objects.
  private removableByKey = new Map<string, PlaylistTrack>();

  /** Invoked when the user confirms removal with the selected entries. */
  onConfirm: ((entries: PlaylistTrack[]) => void) | null = null;
  /** Invoked when the user cancels without removing anything. */
  onCancel: (() => void) | null = null;

  show(groups: DuplicateGroup[]): void {
    this.overlay?.remove();
    this.removableByKey.clear();

    for (const group of groups) {
      for (const dup of group.duplicates) {
        this.removableByKey.set(dup.setVideoId, dup);
      }
    }

    const totalDups = groups.reduce((n, g) => n + g.duplicates.length, 0);

    const groupBlocks = groups
      .map(g => {
        const dupRows = g.duplicates
          .map(d => this.entryRow(d, true))
          .join('');
        return `
        <div class="ytms-dupe-group">
          <div class="ytms-dupe-group-head">
            <span class="ytms-dupe-vid">${this.esc(g.keeper.title)}</span>
            <span class="ytms-dupe-vidid">videoId ${this.esc(g.videoId)}</span>
          </div>
          <div class="ytms-dupe-entry ytms-dupe-keeper">
            <span class="ytms-dupe-keep-badge">${ICONS.keep} Keep</span>
            ${this.entryMeta(g.keeper)}
          </div>
          ${dupRows}
        </div>`;
      })
      .join('');

    const dupWord = totalDups === 1 ? 'entry' : 'entries';
    const videoWord = groups.length === 1 ? 'video' : 'videos';

    const overlay = document.createElement('div');
    overlay.className = 'ytms-overlay';
    overlay.id = 'ytms-dupe-overlay';
    overlay.innerHTML = `
      <div class="ytms-modal ytms-modal-wide" role="dialog" aria-modal="true" aria-label="Duplicates found">
        <div class="ytms-modal-head">
          <div class="ytms-modal-icon-wrap">
            <img
              src="${chrome.runtime.getURL('icons/icon128.png')}"
              alt="YT Music Playlist Tools Logo"
              class="ytms-modal-logo"
            />
          </div>
          <div>
            <div class="ytms-modal-title">Duplicates found</div>
            <div class="ytms-modal-sub">
              ${groups.length} ${videoWord} · ${totalDups} removable ${dupWord}
            </div>
          </div>
        </div>
        <div class="ytms-dupe-scroll">
          ${groupBlocks}
        </div>
        <div class="ytms-modal-foot">
          <button class="ytms-btn-ghost" id="ytms-dupe-cancel">Cancel</button>
          <button class="ytms-btn-solid" id="ytms-dupe-remove">Remove ${totalDups}</button>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);
    this.overlay = overlay;

    overlay
      .querySelector('#ytms-dupe-cancel')
      ?.addEventListener('click', () => this.onCancel?.());

    overlay
      .querySelectorAll<HTMLInputElement>('input.ytms-dupe-check')
      .forEach(cb => cb.addEventListener('change', () => this.updateRemoveCount()));

    overlay
      .querySelector('#ytms-dupe-remove')
      ?.addEventListener('click', () => this.handleConfirm());
  }

  destroy(): void {
    if (!this.overlay) return;
    this.overlay.style.animation = 'ytms-fade-out 0.15s ease forwards';
    setTimeout(() => {
      this.overlay?.remove();
      this.overlay = null;
    }, 160);
  }

  // ─── Private ─────────────────────────────────────────────────────────────

  private handleConfirm(): void {
    if (!this.overlay) return;
    const checked = Array.from(
      this.overlay.querySelectorAll<HTMLInputElement>('input.ytms-dupe-check:checked')
    );
    const selected = checked
      .map(cb => this.removableByKey.get(cb.dataset.key ?? ''))
      .filter((t): t is PlaylistTrack => Boolean(t));
    this.onConfirm?.(selected);
  }

  private updateRemoveCount(): void {
    if (!this.overlay) return;
    const checked = this.overlay.querySelectorAll<HTMLInputElement>(
      'input.ytms-dupe-check:checked'
    ).length;
    const btn = this.overlay.querySelector('#ytms-dupe-remove') as
      | HTMLButtonElement
      | null;
    if (btn) {
      btn.textContent = `Remove ${checked}`;
      btn.disabled = checked === 0;
    }
  }

  private entryRow(track: PlaylistTrack, removable: boolean): string {
    const checkbox = removable
      ? `<label class="ytms-dupe-check-wrap">
           <input
             type="checkbox"
             class="ytms-dupe-check"
             data-key="${this.esc(track.setVideoId)}"
             checked
           />
         </label>`
      : '';
    const badge = removable ? '<span class="ytms-dupe-dup-badge">Duplicate</span>' : '';
    return `
      <div class="ytms-dupe-entry ${removable ? 'ytms-dupe-removable' : 'ytms-dupe-kept'}">
        ${checkbox}
        ${this.entryMeta(track)}
        ${badge}
      </div>`;
  }

  private entryMeta(t: PlaylistTrack): string {
    const artist = t.artist
      ? `${this.esc(t.artist)}${t.duration ? ' · ' + this.esc(t.duration) : ''}`
      : t.duration
        ? this.esc(t.duration)
        : '';
    return `
      <span class="ytms-dupe-pos">#${t.index + 1}</span>
      <span class="ytms-dupe-titles">
        <span class="ytms-dupe-title">${this.esc(t.title)}</span>
        ${artist ? `<span class="ytms-dupe-artist">${artist}</span>` : ''}
      </span>`;
  }

  private esc(str: string): string {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
}
