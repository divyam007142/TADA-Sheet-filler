import { mongoose } from "../lib/mongodb.js";

const generationHistorySchema = new mongoose.Schema(
  {
    filename: { type: String, required: true },
    entriesCount: { type: Number, required: true },
    totalTA: { type: Number, default: 0 },
    totalLodging: { type: Number, default: 0 },
    totalDietary: { type: Number, default: 0 },
    totalAmount: { type: Number, default: 0 },
    targetSheet: { type: String, default: null },
  },
  { timestamps: { createdAt: "createdAt", updatedAt: false } }
);

export interface IGenerationHistory {
  _id: mongoose.Types.ObjectId;
  filename: string;
  entriesCount: number;
  totalTA: number;
  totalLodging: number;
  totalDietary: number;
  totalAmount: number;
  targetSheet: string | null;
  createdAt: Date;
}

export const GenerationHistoryModel = mongoose.model<IGenerationHistory>(
  "GenerationHistory",
  generationHistorySchema
);

export function historyToJson(doc: IGenerationHistory & { _id: mongoose.Types.ObjectId }) {
  return {
    id: doc._id.toString(),
    filename: doc.filename,
    entriesCount: doc.entriesCount,
    totalTA: doc.totalTA ?? 0,
    totalLodging: doc.totalLodging ?? 0,
    totalDietary: doc.totalDietary ?? 0,
    totalAmount: doc.totalAmount ?? 0,
    targetSheet: doc.targetSheet ?? null,
    createdAt: doc.createdAt.toISOString(),
  };
}
