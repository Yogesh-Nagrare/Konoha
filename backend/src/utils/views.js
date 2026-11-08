const plain = (d) => (typeof d?.toObject === "function" ? d.toObject() : d);

export function publicProject(doc) {
  const p = plain(doc);
  return {
    id: String(p._id),
    title: p.title,
    originalName: p.originalName,
    sourceLanguage: p.sourceLanguage,
    detectedLanguage: p.detectedLanguage ?? null,
    targetLanguages: p.targetLanguages ?? [],
    status: p.status,
    error: p.error ?? null,
    durationSec: p.durationSec ?? null,
    dubs: (p.dubs ?? []).map((d) => ({
      language: d.language,
      status: d.status,
      progress: d.progress ?? 0,
      error: d.error ?? null,
      avgScore: d.avgScore ?? null,
      hasAudio: Boolean(d.audioPath),
      voice: d.voice ?? null,
      // hasVideo: Boolean(d.videoPath),
      hasVideo: Boolean(d.audioPath), // the video is built on demand from the dub audio
      hasSrt: Boolean(d.srtPath),
    })),
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  };
}

export function publicSegment(doc, scores = []) {
  const s = plain(doc);
  const qaFor = (language) => {
    const q = scores.find((x) => x.language === language);
    if (!q) return null;
    const o = plain(q);
    return {
      overrunPct: o.overrunPct ?? null,
      similarity: o.similarity ?? null,
      backTranscript: o.backTranscript ?? null, // what the speech engine actually said
      partial: Boolean(o.partial),
      note: o.note ?? null,
    };
  };
  return {
    id: String(s._id),
    idx: s.idx,
    startSec: s.startSec,
    endSec: s.endSec,
    slotSec: +(s.endSec - s.startSec).toFixed(3),
    srcText: s.srcText,
    srcLanguage: s.srcLanguage ?? null,
    srcIsMock: Boolean(s.srcIsMock),
    translations: (s.translations ?? []).map((t) => ({
      language: t.language,
      text: t.text,
      status: t.status,
      edited: Boolean(t.edited),
      needsRender: Boolean(t.needsRender),
      flagged: Boolean(t.flagged),
      flagReason: t.flagReason ?? null,
      score: t.score ?? null,
      fitTries: t.fitTries ?? 0,
      isMock: Boolean(t.isMock),
      hasAudio: Boolean(t.audioPath),
      qa: qaFor(t.language),
    })),
  };
}