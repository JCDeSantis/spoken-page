import { describe, expect, it } from "vitest";
import { parseEnhancedLrc, parseSubtitleFile } from "@/lib/elrc";

describe("enhanced LRC parsing", () => {
  it("parses word tags into word timings and cue text", () => {
    const cues = parseEnhancedLrc("[00:01.25]<00:01.25> Across<00:01.75> the<00:02.25> line<00:02.75>\n");
    expect(cues).toHaveLength(1);
    expect(cues[0]).toMatchObject({ start: 1.25, end: 2.75, text: " Across the line" });
    expect(cues[0]?.words).toEqual([
      { text: " Across", start: 1.25, end: 1.75 },
      { text: " the", start: 1.75, end: 2.25 },
      { text: " line", start: 2.25, end: 2.75 },
    ]);
  });

  it("extends each line until the next line starts", () => {
    const cues = parseEnhancedLrc("[00:01.00]<00:01.00> One\n[00:03.00]Two\n");
    expect(cues[0]?.end).toBe(3);
    expect(cues[0]?.words?.at(-1)?.end).toBe(3);
    expect(cues[1]).toMatchObject({ start: 3, end: 8, text: "Two" });
    expect(cues[1]?.words).toBeUndefined();
  });

  it("honors an explicit closing tag on the final cue", () => {
    const cues = parseEnhancedLrc("[00:00.00]<00:06.00> late<00:07.00>\n");
    expect(cues[0]).toMatchObject({ start: 0, end: 7 });
    expect(cues[0]?.words).toEqual([{ text: " late", start: 6, end: 7 }]);
  });

  it("sorts out-of-order lines so cue ends never precede starts", () => {
    const cues = parseEnhancedLrc("[00:10.00]Second\n[00:02.00]<00:02.50> First\n");
    expect(cues[0]).toMatchObject({ start: 2, end: 10, text: " First" });
    expect(cues[1]).toMatchObject({ start: 10, end: 15, text: "Second" });
    for (const cue of cues) {
      expect(cue.end).toBeGreaterThanOrEqual(cue.start);
    }
  });

  it("treats whitespace after a closing tag as whitespace, not a word", () => {
    const cues = parseEnhancedLrc("[00:01.00]<00:01.00> One<00:02.00> \n[00:05.00]Two\n");
    expect(cues[0]).toMatchObject({ start: 1, end: 2, text: " One " });
    expect(cues[0]?.words).toEqual([{ text: " One ", start: 1, end: 2 }]);
    expect(cues[1]).toMatchObject({ start: 5, text: "Two" });
  });

  it("falls back to SRT parsing via parseSubtitleFile", () => {
    const cues = parseSubtitleFile("1\n00:00:01,250 --> 00:00:03,500\nHello", "chapter.srt");
    expect(cues[0]).toMatchObject({ start: 1.25, end: 3.5, text: "Hello" });
  });
});
