import { compareMediaChronologically } from "./mediaOrder.js";

export function paperVoiceQueue(stories, media) {
  return stories.flatMap(story => {
    if (!story.hasAudio) return [];
    const audio = (media[story.id] || [])
      .filter(item => item.asset_type === "audio" && item.storage_path)
      .sort(compareMediaChronologically)
      .map(item => ({ path: item.storage_path, durationSeconds: item.meta_json?.duration_seconds }));
    return audio.length ? [{ id: story.id, title: story.question, audio }] : [];
  });
}
