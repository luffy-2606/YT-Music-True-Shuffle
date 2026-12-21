/**
 * Duplicate detection and removal for YouTube Music playlists.
 *
 * Detection is intentionally strict and pure:
 *   • A "duplicate" is defined EXCLUSIVELY by exact `videoId` equality.
 *   • Individual playlist entries are distinguished by `setVideoId` (the
 *     per-occurrence token assigned by YouTube Music). The same `videoId`
 *     may appear several times; each occurrence has its own `setVideoId`.
 *   • By default the FIRST occurrence of each video is kept and every later
 *     occurrence is a removable duplicate.
 *   • No fuzzy / title / artist / duration matching is ever performed.
 *     Different `videoId`s are never treated as duplicates.
 *
 * Removal reuses the existing `YtMusicApiClient.editPlaylist` endpoint with
 * `ACTION_REMOVE_VIDEO` actions, batched exactly like `PlaylistShuffler`.
 */

import { logger } from '../utils/logger';
import { sleep, chunk } from '../utils/dom';
import { apiClient } from '../api/ytMusicApi';
import type { PlaylistTrack, RemoveVideoAction } from '../api/types';

// One "keeper" (first occurrence) plus every later occurrence of the same video.
export interface DuplicateGroup {
  videoId: string;
  keeper: PlaylistTrack;
  duplicates: PlaylistTrack[];
}

/**
 * Group the tracks by exact `videoId` equality and return only the groups
 * that contain more than one occurrence.
 *
 * The result is pure data: it does not mutate `tracks` and performs no
 * network calls. Order of the returned groups follows the first occurrence
 * (lowest `index`) for stable, predictable UI.
 */
export function findDuplicateGroups(tracks: PlaylistTrack[]): DuplicateGroup[] {
  const byVideoId = new Map<string, PlaylistTrack[]>();

  for (const track of tracks) {
    // A track without a videoId can never be compared — skip it. We never
    // guess or fall back to any other field.
    if (!track?.videoId) continue;

    const list = byVideoId.get(track.videoId);
    if (list) {
      list.push(track);
    } else {
      byVideoId.set(track.videoId, [track]);
    }
  }

  const groups: DuplicateGroup[] = [];

  for (const [videoId, list] of byVideoId) {
    if (list.length < 2) continue;

    const keeper = list[0];
    if (!keeper) continue; // unreachable, but keep the type safe

    groups.push({
      videoId,
      keeper,
      duplicates: list.slice(1),
    });
  }

  // Stable ordering: sort by the position of the kept (first) occurrence.
  groups.sort((a, b) => a.keeper.index - b.keeper.index);

  return groups;
}

/** Total number of removable duplicate entries across all groups. */
export function countDuplicateEntries(groups: DuplicateGroup[]): number {
  return groups.reduce((n, g) => n + g.duplicates.length, 0);
}

// ─── Removal ─────────────────────────────────────────────────────────────────

// Actions per API request (matches the shuffler).
const BATCH_SIZE = 30;

// Delay between batches (matches the shuffler).
const BATCH_DELAY_MS = 600;

export type DeduperProgressFn = (params: {
  completedRemovals: number;
  totalRemovals: number;
  batchIndex: number;
  totalBatches: number;
}) => void;

/**
 * PlaylistDeduper — removes specific playlist entries via the
 * `browse/edit_playlist` endpoint using `ACTION_REMOVE_VIDEO`.
 *
 * This mirrors `PlaylistShuffler` in structure (batched requests, abort
 * support, progress callbacks) but issues removals instead of moves.
 */
export class PlaylistDeduper {
  private onProgress: DeduperProgressFn | null = null;

  setProgressCallback(fn: DeduperProgressFn): void {
    this.onProgress = fn;
  }

  /**
   * Remove the given entries from `playlistId`.
   *
   * @param playlistId - Raw playlist ID (no "VL" prefix).
   * @param entries    - The exact entries to remove. Each must carry a valid
   *                     `setVideoId` (which occurrence) and `videoId` (the
   *                     video itself).
   * @param signal     - Optional AbortSignal for cancellation.
   */
  async removeDuplicates(
    playlistId: string,
    entries: PlaylistTrack[],
    signal?: AbortSignal
  ): Promise<void> {
    if (entries.length === 0) {
      logger.info('No duplicate entries to remove — nothing to do');
      return;
    }

    this.checkAbort(signal);

    logger.time('removeDuplicates');
    logger.info(
      `Removing ${entries.length} duplicate entr(ies) from playlist ${playlistId}`
    );

    const actions: RemoveVideoAction[] = entries.map(e => ({
      action: 'ACTION_REMOVE_VIDEO',
      setVideoId: e.setVideoId,
      removedVideoId: e.videoId,
    }));

    const batches = chunk(actions, BATCH_SIZE);
    const totalRemovals = actions.length;
    let completedRemovals = 0;

    for (let bi = 0; bi < batches.length; bi++) {
      this.checkAbort(signal);

      const batch = batches[bi]!;
      await apiClient.editPlaylist(playlistId, batch);

      completedRemovals += batch.length;

      this.onProgress?.({
        completedRemovals,
        totalRemovals,
        batchIndex: bi + 1,
        totalBatches: batches.length,
      });

      // Skip the delay after the last batch
      if (bi < batches.length - 1) {
        this.checkAbort(signal);
        await sleep(BATCH_DELAY_MS);
      }
    }

    logger.timeEnd('removeDuplicates');
    logger.info(`Duplicate removal complete (${completedRemovals} removed)`);
  }

  private checkAbort(signal?: AbortSignal): void {
    if (signal?.aborted) {
      throw new DOMException('Removal cancelled by user', 'AbortError');
    }
  }
}

export const playlistDeduper = new PlaylistDeduper();
