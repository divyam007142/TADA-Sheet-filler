import { mongoose } from "../lib/mongodb.js";

const settingsSchema = new mongoose.Schema(
  {
    bikeRate: { type: Number, default: 4 },
    carRate: { type: Number, default: 10 },
    trainRate: { type: Number, default: 2 },
    busRate: { type: Number, default: 2 },
    dailyLodging: { type: Number, default: 0 },
    dailyDietary: { type: Number, default: 0 },
  },
  { timestamps: { createdAt: false, updatedAt: "updatedAt" } }
);

export interface ISettings {
  _id: mongoose.Types.ObjectId;
  bikeRate: number;
  carRate: number;
  trainRate: number;
  busRate: number;
  dailyLodging: number;
  dailyDietary: number;
  updatedAt: Date;
}

export const SettingsModel = mongoose.model<ISettings>("Settings", settingsSchema);

export function settingsToJson(doc: ISettings & { _id: mongoose.Types.ObjectId }) {
  return {
    id: doc._id.toString(),
    bikeRate: doc.bikeRate,
    carRate: doc.carRate,
    trainRate: doc.trainRate,
    busRate: doc.busRate,
    dailyLodging: doc.dailyLodging ?? 0,
    dailyDietary: doc.dailyDietary ?? 0,
    updatedAt: doc.updatedAt.toISOString(),
  };
}
