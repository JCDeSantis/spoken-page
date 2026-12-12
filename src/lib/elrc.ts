import { SubtitleCue, SubtitleWord } from "@/lib/types";
import { parseSubtitle } from "@/lib/srt";

/** Enhanced/plain LRC line timestamps: [mm:ss.xx] or [mm:ss.xxx]. */
const LINE_TIMESTAMP = /^\[(\d{1,3}):(\d{1,2})\.(\d{1,3})](.*)$/;
/** In-line word timestamps used by enhanced LRC: <mm:ss.xx>. */
const WORD_TIMESTAMP = /<(\d{1,3}):(\d{1,2})\.(\d{1,3})>/g;

function tagSeconds(minutesText: string, secondsText: string, fractionText: string) {
  const fraction = Number(fractionText.padEnd(3, "0"));
  return Number(minutesText) * 60 + Number(secondsText) + fraction / 1000;
}

/**
 * Parses enhanced LRC (.elrc) content into cues with word-level timings.
 * Plain LRC lines (a single line timestamp, no word tags) are supported as a
 * fallback and simply produce cues without word timings.
 */
export function parseEnhancedLrc(text: string) {
  const normalized = text.replace(/^\uFEFF/, "").replace(/\r/g, "").trim();
  if (!normalized) {
    return [] satisfies SubtitleCue[];
  }

  const parsed: SubtitleCue[] = [];
  const lines = normalized.split("\n");

  for (const line of lines) {
    const lineMatch = line.match(LINE_TIMESTAMP);
    if (!lineMatch) {
      continue;
    }

    const [, minutes, seconds, fraction, remainder] = lineMatch;
    const start = tagSeconds(minutes!, seconds!, fraction!);
    WORD_TIMESTAMP.lastIndex = 0;

    const tags: Array<{ index: number; end: number; time: number }> = [];
    for (const match of remainder!.matchAll(WORD_TIMESTAMP)) {
      const tagIndex = match.index ?? 0;
      tags.push({ index: tagIndex, end: tagIndex + match[0].length, time: tagSeconds(match[1]!, match[2]!, match[3]!) });
    }

    let lead = tags.length ? remainder!.slice(0, tags[0]!.index) : remainder!;
    const words: SubtitleWord[] = [];
    let bareEnd: number | null = null;

    for (let index = 0; index < tags.length; index += 1) {
      const chunkEnd = index + 1 < tags.length ? tags[index + 1]!.index : remainder!.length;
      const chunk = remainder!.slice(tags[index]!.end, chunkEnd);
      if (!chunk || !chunk.trim()) {
        // Empty or whitespace-only chunks after a tag are separators, not
        // words. Keep the line text intact by folding them into the
        // surrounding word or lead, and treat a bare final tag (with or
        // without trailing whitespace) as the explicit end of the line.
        if (chunk && words.length) {
          words[words.length - 1]!.text += chunk;
        } else if (chunk) {
          lead = lead + chunk;
        }
        if (index === tags.length - 1) {
          bareEnd = tags[index]!.time;
        }
        continue;
      }
      // Tags followed by text start a word; the text between a tag and the
      // next tag belongs to that word, separators included.
      words.push({ text: chunk, start: tags[index]!.time, end: 0 });
    }

    if (!lead && !words.length) {
      continue;
    }

    parsed.push({
      id: `${start}-${parsed.length}`,
      start,
      end: bareEnd ?? start,
      text: lead + words.map((word) => word.text).join(""),
      words: words.length ? words : undefined,
    });
  }

  if (!parsed.length) {
    return [] satisfies SubtitleCue[];
  }

  // Order cues by timestamp before deriving end times: out-of-order lines
  // must not produce a cue whose end precedes its start.
  parsed.sort((a, b) => a.start - b.start);

  // An explicit closing tag is authoritative even for the final cue; lines
  // without one last until the next line starts (or 5s for the final line).
  return parsed.map((cue, index) => {
    const next = parsed[index + 1];
    const fallbackEnd = next ? next.start : cue.start + 5;
    const end = cue.end > cue.start ? cue.end : fallbackEnd;
    return {
      ...cue,
      end,
      words: cue.words?.map((word, wordIndex) => ({
        ...word,
        end: wordIndex + 1 < cue.words!.length ? cue.words![wordIndex + 1]!.start : end,
      })),
    };
  }) satisfies SubtitleCue[];
}

/** Parses SRT, WebVTT, plain LRC, or enhanced LRC content into player cues. */
export function parseSubtitleFile(text: string, filename = "") {
  const extension = filename.toLowerCase().split(".").pop() ?? "";
  if (extension === "lrc" || extension === "elrc") {
    return parseEnhancedLrc(text);
  }

  const cues = parseSubtitle(text);
  return cues.length ? cues : parseEnhancedLrc(text);
}
