import Segment from "../models/Segment.js";

export const translationSet = (fields) =>
  Object.fromEntries(Object.entries(fields).map(([k, v]) => [`translations.$[t].${k}`, v]));

export async function updateTranslation(segmentId, language, fields) {
  await Segment.updateOne(
    { _id: segmentId, "translations.language": { $ne: language } },
    { $push: { translations: { language, status: "pending", text: "" } } }
  );
  await Segment.updateOne({ _id: segmentId }, { $set: translationSet(fields) }, { arrayFilters: [{ "t.language": language }] });
}